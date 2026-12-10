-- Add customer_cp (postal code) field to orders table

ALTER TABLE orders
ADD COLUMN IF NOT EXISTS customer_cp VARCHAR(20);

COMMENT ON COLUMN orders.customer_cp IS 'Customer postal code (código postal)';
