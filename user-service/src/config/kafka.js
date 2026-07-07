const { Kafka } = require("kafkajs");
const logger = require("../config/logger.js");
const { config } = require("../config/index");

const kafka = new Kafka({
  clientId: config.KAFKA_CLIENT_ID,
  brokers: [config.KAFKA_BROKER || "localhost:9093"],
  logLevel: logger.error,
  retry: {
    initialRetryTime: 300,
    retries: 8,
    maxRetryTime: 30000,
  },
});

const producer = kafka.producer({
  allowAutoTopicCreation: true,
  transactionTimeout: 30000,
  idempotent: true,
  maxInFlightRequests: 5,
  retry: {
    retries: 5,
  },
});

let isConnected = false;

const connectProducer = async () => {
  if (!isConnected) {
    await producer.connect();
    isConnected = true;
    logger.info("kafka Producer Connected");
  }
};
const disConnectProducer = async () => {
  if (!isConnected) {
    await producer.disconnect();
    isConnected = false;
    logger.info("kafka Producer DisConnected");
  }
};

process.on("SIGTERM", disConnectProducer);
process.on("SIGINT", disConnectProducer);

module.exports = { kafka, producer, connectProducer, disConnectProducer };
