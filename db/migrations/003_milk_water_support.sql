-- Madhukar Aqua ERP migration 003:
-- Add confirmed Milk + Water tracking support.
-- - products.category ('water' | 'milk' | 'other')
-- - delivery_stops.milk_quantity for milk deliveries alongside water jar counts

ALTER TABLE products
    ADD COLUMN category VARCHAR(16) NOT NULL DEFAULT 'water' AFTER unit_name,
    ADD CONSTRAINT ck_products_category CHECK (category IN ('water', 'milk', 'other')),
    ADD INDEX ix_products_category_active (category, is_active);

ALTER TABLE delivery_stops
    ADD COLUMN milk_quantity DECIMAL(12,3) NOT NULL DEFAULT 0 AFTER delivered_quantity,
    ADD CONSTRAINT ck_delivery_stops_milk_qty CHECK (milk_quantity >= 0);
