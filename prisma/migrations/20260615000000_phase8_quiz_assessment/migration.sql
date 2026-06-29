-- Phase 8: Assessment context — quizzes, questions, options, attempts, answers.
-- Quiz/Question/Option = authoring aggregate (BigInt). Attempt/Answer = runtime (uuid).

-- 1) Enums --------------------------------------------------------------------
CREATE TYPE "QuestionType"      AS ENUM ('MULTIPLE_CHOICE', 'TRUE_FALSE');
CREATE TYPE "QuizAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'GRADED', 'ABANDONED');

-- 2) quizzes ------------------------------------------------------------------
CREATE TABLE "quizzes" (
  "id"              BIGSERIAL      NOT NULL,
  "lesson_id"       BIGINT         NOT NULL,
  "title"           VARCHAR(200)   NOT NULL,
  "description"     TEXT,
  "passing_score"   INTEGER        NOT NULL DEFAULT 70,
  "total_marks"     INTEGER        NOT NULL DEFAULT 0,
  "time_limit_mins" INTEGER,
  "max_attempts"    INTEGER,
  "is_published"    BOOLEAN        NOT NULL DEFAULT false,
  "is_deleted"      BOOLEAN        NOT NULL DEFAULT false,
  "created_at"      TIMESTAMP(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"      TIMESTAMP(3)   NOT NULL,
  CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- 3) questions ----------------------------------------------------------------
CREATE TABLE "questions" (
  "id"            BIGSERIAL       NOT NULL,
  "quiz_id"       BIGINT          NOT NULL,
  "question_text" TEXT            NOT NULL,
  "type"          "QuestionType"  NOT NULL,
  "points"        INTEGER         NOT NULL DEFAULT 1,
  "order_index"   INTEGER         NOT NULL,
  "created_at"    TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- 4) question_options ---------------------------------------------------------
CREATE TABLE "question_options" (
  "id"          BIGSERIAL NOT NULL,
  "question_id" BIGINT    NOT NULL,
  "option_text" TEXT      NOT NULL,
  "is_correct"  BOOLEAN   NOT NULL,
  "order_index" INTEGER   NOT NULL,
  CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- 5) quiz_attempts ------------------------------------------------------------
CREATE TABLE "quiz_attempts" (
  "id"           TEXT                NOT NULL,
  "quiz_id"      BIGINT              NOT NULL,
  "user_id"      TEXT                NOT NULL,
  "status"       "QuizAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "score"        INTEGER             NOT NULL DEFAULT 0,
  "is_passed"    BOOLEAN             NOT NULL DEFAULT false,
  "started_at"   TIMESTAMP(3)        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3),
  "expires_at"   TIMESTAMP(3),
  CONSTRAINT "quiz_attempts_pkey" PRIMARY KEY ("id")
);

-- 6) attempt_answers ----------------------------------------------------------
CREATE TABLE "attempt_answers" (
  "id"                 TEXT    NOT NULL,
  "attempt_id"         TEXT    NOT NULL,
  "question_id"        BIGINT  NOT NULL,
  "selected_option_id" BIGINT,
  "text_answer"        TEXT,
  "is_correct"         BOOLEAN,
  CONSTRAINT "attempt_answers_pkey" PRIMARY KEY ("id")
);

-- 7) Indexes ------------------------------------------------------------------
CREATE UNIQUE INDEX "quizzes_lesson_id_key"               ON "quizzes"("lesson_id");
CREATE INDEX        "quizzes_is_published_idx"            ON "quizzes"("is_published");

CREATE UNIQUE INDEX "questions_quiz_id_order_index_key"   ON "questions"("quiz_id", "order_index");
CREATE INDEX        "questions_quiz_id_idx"               ON "questions"("quiz_id");

CREATE INDEX        "question_options_question_id_idx"    ON "question_options"("question_id");

CREATE INDEX        "quiz_attempts_quiz_id_user_id_idx"   ON "quiz_attempts"("quiz_id", "user_id");
CREATE INDEX        "quiz_attempts_user_id_idx"           ON "quiz_attempts"("user_id");
CREATE INDEX        "quiz_attempts_status_expires_at_idx" ON "quiz_attempts"("status", "expires_at");
CREATE INDEX        "quiz_attempts_quiz_id_status_idx"    ON "quiz_attempts"("quiz_id", "status");

CREATE UNIQUE INDEX "attempt_answers_attempt_id_question_id_key" ON "attempt_answers"("attempt_id", "question_id");
CREATE INDEX        "attempt_answers_attempt_id_idx"      ON "attempt_answers"("attempt_id");

-- 8) CHECK constraints (not expressible in Prisma schema; migrate-only) --------
ALTER TABLE "quizzes"          ADD CONSTRAINT "quizzes_passing_score_check"        CHECK ("passing_score" BETWEEN 0 AND 100);
ALTER TABLE "questions"        ADD CONSTRAINT "questions_points_check"             CHECK ("points" >= 1);
ALTER TABLE "questions"        ADD CONSTRAINT "questions_order_index_check"        CHECK ("order_index" >= 1);
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_order_index_check" CHECK ("order_index" >= 1);
ALTER TABLE "quiz_attempts"    ADD CONSTRAINT "quiz_attempts_score_check"          CHECK ("score" BETWEEN 0 AND 100);

-- 9) Foreign keys -------------------------------------------------------------
ALTER TABLE "quizzes"          ADD CONSTRAINT "quizzes_lesson_id_fkey"
  FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id")          ON DELETE CASCADE  ON UPDATE CASCADE;

ALTER TABLE "questions"        ADD CONSTRAINT "questions_quiz_id_fkey"
  FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id")            ON DELETE CASCADE  ON UPDATE CASCADE;

ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_fkey"
  FOREIGN KEY ("question_id") REFERENCES "questions"("id")      ON DELETE CASCADE  ON UPDATE CASCADE;

ALTER TABLE "quiz_attempts"    ADD CONSTRAINT "quiz_attempts_quiz_id_fkey"
  FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id")            ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "quiz_attempts"    ADD CONSTRAINT "quiz_attempts_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id")             ON DELETE CASCADE  ON UPDATE CASCADE;

ALTER TABLE "attempt_answers"  ADD CONSTRAINT "attempt_answers_attempt_id_fkey"
  FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id")  ON DELETE CASCADE  ON UPDATE CASCADE;

ALTER TABLE "attempt_answers"  ADD CONSTRAINT "attempt_answers_question_id_fkey"
  FOREIGN KEY ("question_id") REFERENCES "questions"("id")     ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "attempt_answers"  ADD CONSTRAINT "attempt_answers_selected_option_id_fkey"
  FOREIGN KEY ("selected_option_id") REFERENCES "question_options"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
