const { config } = require("../config");
const crypto = require("crypto");
const { redis } = require("../config/redis");
const { TooManyRequestsError, BadRequestError } = require("./error");
const otpGenerator = require("otp-generator");

const RATE_MAX = parseInt(config.OTP_RATE_MAX_PER_HOUR || "5", 10);
const HMAC_SECRET = config.OTP_HMAC_SECRET;
const OTP_TTL = parseInt(config.OTP_TTL || "300", 10);
const OTP_ATTEMPT_MAX = parseInt(config.OTP_MAX_VERIFY_ATTEMPTS || "5", 10);

function hmacFor(email, otp) {
  return crypto
    .createHmac("sha256", HMAC_SECRET)
    .update(email + ":" + otp)
    .digest("hex");
}

const generateAndStoreOtp = async (meta) => {
  // how many otp you can sent in one hour
  const rateKey = `otp:rate:${meta.email}`;
  const sentCount = parseInt((await redis.get(rateKey)) || "0", 10);

  if (sentCount >= RATE_MAX) {
    throw new TooManyRequestsError(
      "Too many OTP requests. Please try again after hour.",
      "OTP_RATE_LIMIT",
    );
  }

  const otp = otpGenerator.generate(6, {
    upperCaseAlphabets: false,
    specialChars: false,
    lowerCaseAlphabets: false,
    digits: true,
  });

  const otpSessionId = crypto.randomUUID();
  const hashedOtp = hmacFor(meta.email, otp);

  await redis.set(
    `otp:otpSession:${otpSessionId}`,
    JSON.stringify({ ...meta, hashedOtp }),
    "EX",
    OTP_TTL,
  );

  await redis.incr(rateKey);
  await redis.expire(rateKey, 3600);
  return { otp, otpSessionId };
};

const verifyOtp = async (otp, otpSessionId) => {
  const rawData = await redis.get(`otp:otpSession:${otpSessionId}`);
  if (!rawData) return null;

  const meta = JSON.parse(rawData);
  const { hashedOtp: storedOtp } = meta;

  const attemptsKey = `otp:attempts:${meta.email}`;
  const attempts = parseInt((await redis.get(attemptsKey)) || "0", 10);
  if (attempts >= OTP_ATTEMPT_MAX) {
    throw new TooManyRequestsError(
      "Too many OTP verification attempts,please try after some time",
      "OTP_ATTEMPT_LIMIT",
    );
  }

  const hashedReceivedOtp = hmacFor(meta.email, otp);
  const receivedOtpBuffer = Buffer.from(hashedReceivedOtp);
  const storedOtpBuffer = Buffer.from(storedOtp);

  if (receivedOtpBuffer.length !== storedOtpBuffer.length) {
    return null;
  }

  if (
    crypto.timingSafeEqual(receivedOtpBuffer, storedOtpBuffer)
  ) {
    delete meta.hashedOtp;
    await redis.del(`otp:otpSession:${otpSessionId}`, attemptsKey);
    await redis.del(`otp:rate:${meta.email}`);
    return meta;
  }

  await redis.incr(attemptsKey);
  await redis.expire(attemptsKey, OTP_TTL);
  return null;
};

module.exports = { generateAndStoreOtp, verifyOtp };
