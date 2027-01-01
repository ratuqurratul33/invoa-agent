-- A newer purchase invalidates the reviewed candidate even when active HPP is unchanged.
-- base_price_version remains the sequence of approved prices in ingredient_price_histories.
ALTER TABLE ingredients
    ADD COLUMN price_version INT NOT NULL DEFAULT 1 CHECK (price_version > 0);

CREATE FUNCTION advance_price_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.price_version := OLD.price_version + 1;
    RETURN NEW;
END;
$$;

CREATE TRIGGER ingredients_advance_price_version
BEFORE UPDATE ON ingredients
FOR EACH ROW WHEN (
    OLD.latest_purchase_price_rp IS DISTINCT FROM NEW.latest_purchase_price_rp
    OR OLD.base_unit_price_rp IS DISTINCT FROM NEW.base_unit_price_rp
    OR OLD.base_unit IS DISTINCT FROM NEW.base_unit
)
EXECUTE FUNCTION advance_price_version();

CREATE TRIGGER menu_items_advance_price_version
BEFORE UPDATE ON menu_items
FOR EACH ROW WHEN (OLD.selling_price_rp IS DISTINCT FROM NEW.selling_price_rp)
EXECUTE FUNCTION advance_price_version();
