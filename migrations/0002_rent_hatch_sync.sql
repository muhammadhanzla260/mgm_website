ALTER TABLE "media" ADD COLUMN "rh_file_id" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "rh_product_id" text;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_rh_file_id_unique" UNIQUE("rh_file_id");--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_rh_product_id_unique" UNIQUE("rh_product_id");