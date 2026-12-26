import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "../../config/db";
import { env } from "../../config/env";
import { ApiError } from "../../middleware/error";
import { signAccessToken, AuthUser } from "../../middleware/auth";

export interface AuthResult {
  user: AuthUser;
  accessToken: string;
  refreshToken: string; // raw — stored hashed, sent as httpOnly cookie
}

function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function newRefreshToken(): string {
  return crypto.randomBytes(48).toString("hex");
}

async function issueRefreshToken(userId: string, userAgent?: string, ip?: string): Promise<string> {
  const raw = newRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 3600 * 1000),
      userAgent,
      ip,
    },
  });
  return raw;
}

export async function register(
  email: string,
  username: string,
  password: string,
  meta: { userAgent?: string; ip?: string }
): Promise<AuthResult> {
  const existing = await prisma.user.findFirst({ where: { OR: [{ email }, { username }] } });
  if (existing) throw new ApiError(409, "CONFLICT", "Email or username already registered");

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { email: email.toLowerCase(), username, passwordHash },
  });
  await prisma.leaderboardEntry.create({ data: { userId: user.id } });

  const authUser: AuthUser = { id: user.id, email: user.email, username: user.username, role: user.role };
  return {
    user: authUser,
    accessToken: signAccessToken(authUser),
    refreshToken: await issueRefreshToken(user.id, meta.userAgent, meta.ip),
  };
}

export async function login(
  email: string,
  password: string,
  meta: { userAgent?: string; ip?: string }
): Promise<AuthResult> {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  }
  const authUser: AuthUser = { id: user.id, email: user.email, username: user.username, role: user.role };
  return {
    user: authUser,
    accessToken: signAccessToken(authUser),
    refreshToken: await issueRefreshToken(user.id, meta.userAgent, meta.ip),
  };
}

/** Refresh-token rotation: the presented token is revoked and replaced. */
export async function refresh(rawToken: string, meta: { userAgent?: string; ip?: string }): Promise<AuthResult> {
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!record || record.revokedAt || record.expiresAt < new Date()) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Refresh token invalid or expired");
  }
  await prisma.refreshToken.update({ where: { id: record.id }, data: { revokedAt: new Date() } });

  const user = await prisma.user.findUnique({ where: { id: record.userId } });
  if (!user) throw new ApiError(401, "INVALID_REFRESH_TOKEN", "User no longer exists");

  const authUser: AuthUser = { id: user.id, email: user.email, username: user.username, role: user.role };
  return {
    user: authUser,
    accessToken: signAccessToken(authUser),
    refreshToken: await issueRefreshToken(user.id, meta.userAgent, meta.ip),
  };
}

export async function logout(rawToken: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { leaderboard: true },
  });
  if (!user) throw new ApiError(404, "NOT_FOUND", "User not found");
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    role: user.role,
    avatarUrl: user.avatarUrl,
    points: user.points,
    leaderboard: user.leaderboard,
    createdAt: user.createdAt,
  };
}
