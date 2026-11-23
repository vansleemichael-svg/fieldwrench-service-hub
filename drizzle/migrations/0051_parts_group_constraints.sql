-- Allow the "parts" office preset and its permission template rows.
ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_group_key_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_group_key_check CHECK (group_key = ANY (ARRAY['admin','supervisor','office','technician','parts']));
ALTER TABLE public.user_roles DROP CONSTRAINT user_roles_preset_check;
ALTER TABLE public.user_roles ADD CONSTRAINT user_roles_preset_check CHECK (preset IN ('supervisor','parts'));
