ALTER TABLE public.equipment ADD COLUMN IF NOT EXISTS building_location text;

CREATE TRIGGER audit_changes
AFTER INSERT OR UPDATE OR DELETE ON public.equipment
FOR EACH ROW EXECUTE FUNCTION audit_row();