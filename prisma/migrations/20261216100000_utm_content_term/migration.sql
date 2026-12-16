-- utm_content and utm_term of each order's first and last visit, next to the source, medium and campaign already kept.
ALTER TABLE "order_attribution" ADD COLUMN "first_content" TEXT, ADD COLUMN "first_term" TEXT, ADD COLUMN "last_content" TEXT, ADD COLUMN "last_term" TEXT;
