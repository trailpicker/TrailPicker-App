CREATE TABLE "MealTemplateRecord" (
  "userId" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MealTemplateRecord_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "MealTemplateRecord" ADD CONSTRAINT "MealTemplateRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
