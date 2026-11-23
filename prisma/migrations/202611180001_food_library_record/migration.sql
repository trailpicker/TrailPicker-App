CREATE TABLE "FoodLibraryRecord" (
    "userId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FoodLibraryRecord_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "FoodLibraryRecord" ADD CONSTRAINT "FoodLibraryRecord_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
