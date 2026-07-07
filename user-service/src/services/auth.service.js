const { sendOtpEmail, verifyOtpEmail } = require("../utils/email");
const {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} = require("../utils/error");
const bcrypt = require("bcrypt");
const prisma = require("../config/prisma");
const jwt = require("jsonwebtoken");
const {
  generateAndStoreOtp,
  verifyOtp: verifyStoredOtp,
} = require("../utils/otp");
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} = require("../utils/auth");
const { config } = require("../config");
const { redis } = require("../config/redis");
const notificationProducer = require("../kafka/producer/notification.producer");
const logger = require("../config/logger");

const sendOtp = async ({ firstName, lastName, email, password }) => {
  if (!email) {
    throw new BadRequestError("Email is required");
  }

  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (existingUser) {
    throw new ConflictError("User with this email already exists");
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  const meta = { firstName, lastName, email, hashedPassword };
  const { otp, otpSessionId } = await generateAndStoreOtp(meta);

  // const emailResult = await sendOtpEmail(email, otp);
  await notificationProducer.sendOtpEmail(email, otp, config.OTP_TTL / 60);
  logger.info(`OTP Email Queued for : ${email}`);
  return { otpSessionId, otp };
};

const verifyOtp = async (otpSessionId, otp) => {
  const meta = await verifyStoredOtp(otp, otpSessionId);
  if (!meta) {
    throw new BadRequestError("Invalid or expired OTP", "OTP_INVALID");
  }

  const user = await prisma.user.create({
    data: {
      firstName: meta.firstName,
      lastName: meta.lastName,
      email: meta.email,
      password: meta.hashedPassword,
      emailVerified: true,
    },
  }); 

  // await verifyOtpEmail(meta);
  await notificationProducer.sendWelcomeEmail(user.email, user.firstName);
  const { password, ...safeUser } = user;
  return safeUser;
};

const login = async (email, password, deviceId) => {
  const existingUser = await prisma.user.findUnique({
    where: { email },
  });

  if (!existingUser) {
    throw new BadRequestError("User with this email does not exist");
  }

  const isPasswordMatch = await bcrypt.compare(password, existingUser.password);
  if (!isPasswordMatch) {
    throw new BadRequestError("Invalid Password");
  }

  const accessToken = generateAccessToken(existingUser.id);
  const refreshToken = generateRefreshToken(existingUser.id);
  const { jti } = jwt.decode(refreshToken);
  await redis.set(
    `refreshToken:${existingUser.id}:${deviceId}`,
    jti,
    "EX",
    config.REFRESH_TOKEN_EXP_SEC,
  );

  const { password: _password, ...safeUser } = existingUser;
  await redis.set(
    `user:${existingUser.id}`,
    JSON.stringify(safeUser),
    "EX",
    config.REDIS_USER_TTL,
  );

  return { accessToken, refreshToken, loggedInUser: safeUser };
};

const rotateRefreshToken = async (refreshToken, deviceId) => {
  const payload = verifyRefreshToken(refreshToken);

  const { id: userId, jti } = payload;

  const storedJti = await redis.get(`refreshToken:${userId}:${deviceId}`);
  if (!storedJti) {
    throw new ForbiddenError("Session Expired", "Login AGAIN");
  }
  if (storedJti !== jti) {
    await redis.del(`refreshToken:${userId}:${deviceId}`);
    throw new ForbiddenError("Refresh token reused", "LOGIN AGAIN");
  }

  const newAccessToken = generateAccessToken(payload.id);
  const newRefreshToken = generateRefreshToken(payload.id);
  const { jti: newJti } = jwt.decode(newRefreshToken);
  await redis.set(
    `refreshToken:${payload.id}:${deviceId}`,
    newJti,
    "EX",
    config.REFRESH_TOKEN_EXP_SEC,
  );
  return { newAccessToken, newRefreshToken };
};

module.exports = { sendOtp, verifyOtp, login, rotateRefreshToken };
