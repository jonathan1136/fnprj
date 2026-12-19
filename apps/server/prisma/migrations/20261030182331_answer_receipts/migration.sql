-- CreateTable
CREATE TABLE "answer_receipts" (
    "idempotency_key" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "answer_receipts_pkey" PRIMARY KEY ("idempotency_key")
);

-- CreateIndex
CREATE INDEX "answer_receipts_attempt_id_sequence_idx" ON "answer_receipts"("attempt_id", "sequence");

-- AddForeignKey
ALTER TABLE "answer_receipts" ADD CONSTRAINT "answer_receipts_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "exam_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
