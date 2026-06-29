-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('stripe');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('CHARGE', 'REFUND');

-- CreateTable
CREATE TABLE "course_prices" (
  "course_id" BIGINT NOT NULL,
  "amount" INTEGER NOT NULL DEFAULT 0,
  "currency" VARCHAR(10) NOT NULL DEFAULT 'usd',
  "is_free" BOOLEAN NOT NULL DEFAULT false,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "course_prices_pkey" PRIMARY KEY ("course_id")
);
CREATE INDEX "course_prices_is_free_idx" ON "course_prices"("is_free");

-- CreateTable
CREATE TABLE "payment_intents" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "course_id" BIGINT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
  "provider" "PaymentProvider" NOT NULL DEFAULT 'stripe',
  "provider_ref" VARCHAR(255),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payment_intents_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_intents_provider_ref_key" ON "payment_intents"("provider_ref");
CREATE INDEX "payment_intents_user_id_course_id_idx" ON "payment_intents"("user_id","course_id");
CREATE INDEX "payment_intents_course_id_idx" ON "payment_intents"("course_id");
CREATE INDEX "payment_intents_status_idx" ON "payment_intents"("status");

-- CreateTable
CREATE TABLE "transactions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "course_id" BIGINT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" VARCHAR(10) NOT NULL,
  "type" "TransactionType" NOT NULL,
  "provider" "PaymentProvider" NOT NULL DEFAULT 'stripe',
  "provider_ref" VARCHAR(255) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "transactions_user_id_course_id_idx" ON "transactions"("user_id","course_id");
CREATE INDEX "transactions_provider_ref_idx" ON "transactions"("provider_ref");
CREATE INDEX "transactions_course_id_idx" ON "transactions"("course_id");

