CREATE TABLE "google_classroom_connections" (
  "user_id" UUID NOT NULL,
  "encrypted_access_token" TEXT,
  "encrypted_refresh_token" TEXT,
  "token_expires_at" TIMESTAMPTZ(3),
  "google_email" VARCHAR(320),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "google_classroom_connections_pkey" PRIMARY KEY ("user_id")
);
CREATE TABLE "google_classroom_courses" (
  "id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "google_course_id" VARCHAR(100) NOT NULL,
  "google_course_name" VARCHAR(250) NOT NULL,
  "last_synced_at" TIMESTAMPTZ(3),
  CONSTRAINT "google_classroom_courses_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "google_classroom_enrollments" (
  "classroom_course_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "google_user_id" VARCHAR(100) NOT NULL,
  "google_email" VARCHAR(320) NOT NULL,
  CONSTRAINT "google_classroom_enrollments_pkey" PRIMARY KEY ("classroom_course_id", "user_id")
);
CREATE UNIQUE INDEX "google_classroom_courses_course_id_google_course_id_key" ON "google_classroom_courses"("course_id", "google_course_id");
CREATE INDEX "google_classroom_courses_google_course_id_idx" ON "google_classroom_courses"("google_course_id");
CREATE UNIQUE INDEX "google_classroom_enrollments_classroom_course_id_google_user_id_key" ON "google_classroom_enrollments"("classroom_course_id", "google_user_id");
ALTER TABLE "google_classroom_connections" ADD CONSTRAINT "google_classroom_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_classroom_courses" ADD CONSTRAINT "google_classroom_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_classroom_enrollments" ADD CONSTRAINT "google_classroom_enrollments_classroom_course_id_fkey" FOREIGN KEY ("classroom_course_id") REFERENCES "google_classroom_courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "google_classroom_enrollments" ADD CONSTRAINT "google_classroom_enrollments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
