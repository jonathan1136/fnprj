-- CreateEnum
CREATE TYPE "AclEffect" AS ENUM ('ALLOW', 'DENY');

-- CreateTable
CREATE TABLE "access_control_entries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "resource_type" VARCHAR(80) NOT NULL,
    "resource_id" VARCHAR(100) NOT NULL DEFAULT '*',
    "effect" "AclEffect" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "access_control_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "access_control_entries_user_id_resource_type_resource_id_idx" ON "access_control_entries"("user_id", "resource_type", "resource_id");

-- CreateIndex
CREATE UNIQUE INDEX "access_control_entries_user_id_permission_id_resource_type__key" ON "access_control_entries"("user_id", "permission_id", "resource_type", "resource_id");

-- AddForeignKey
ALTER TABLE "access_control_entries" ADD CONSTRAINT "access_control_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_control_entries" ADD CONSTRAINT "access_control_entries_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_control_entries" ADD CONSTRAINT "access_control_entries_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
