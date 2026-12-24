-- =============================================================================
-- OPCIONAL: Políticas RLS estrictas (SOLO aplicar tras verificar en pruebas)
-- ADVERTENCIA: si tu app en producción actualmente consulta tablas sin sesión
-- de Supabase Auth, ejecutar este archivo podría bloquear la app en vivo.
-- Primero comprueba en Supabase > Authentication > Policies cómo accede hoy
-- tu aplicación y prueba este script en un entorno de prueba o fuera de horario.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_orinoco_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.usuarios
    WHERE id = auth.uid()
      AND activo = TRUE
      AND es_admin_principal = TRUE
  );
$$;

ALTER TABLE public.configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.detalle_ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.creditos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cuotas_creditos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.abonos_creditos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditorias_fisicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bitacora_seguridad ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'inventario',
    'ventas',
    'detalle_ventas',
    'creditos',
    'cuotas_creditos',
    'abonos_creditos',
    'auditorias_fisicas'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_auth_select" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_auth_insert" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_auth_update" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_auth_delete" ON public.%I', tbl, tbl);

    EXECUTE format('CREATE POLICY "%s_auth_select" ON public.%I FOR SELECT TO authenticated USING (true)', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_auth_insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (true)', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_auth_update" ON public.%I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_auth_delete" ON public.%I FOR DELETE TO authenticated USING (public.is_orinoco_admin())', tbl, tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "configuracion_auth_select" ON public.configuracion;
DROP POLICY IF EXISTS "configuracion_auth_insert" ON public.configuracion;
DROP POLICY IF EXISTS "configuracion_auth_update" ON public.configuracion;
CREATE POLICY "configuracion_auth_select" ON public.configuracion FOR SELECT TO authenticated USING (true);
CREATE POLICY "configuracion_auth_insert" ON public.configuracion FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "configuracion_auth_update" ON public.configuracion FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "usuarios_auth_select" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_auth_insert" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_auth_update" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_auth_delete" ON public.usuarios;
CREATE POLICY "usuarios_auth_select" ON public.usuarios FOR SELECT TO authenticated USING (true);
CREATE POLICY "usuarios_auth_insert" ON public.usuarios FOR INSERT TO authenticated WITH CHECK (id = auth.uid() OR public.is_orinoco_admin());
CREATE POLICY "usuarios_auth_update" ON public.usuarios FOR UPDATE TO authenticated USING (id = auth.uid() OR public.is_orinoco_admin()) WITH CHECK (id = auth.uid() OR public.is_orinoco_admin());
CREATE POLICY "usuarios_auth_delete" ON public.usuarios FOR DELETE TO authenticated USING (public.is_orinoco_admin() AND es_admin_principal = FALSE);

DROP POLICY IF EXISTS "bitacora_auth_select" ON public.bitacora_seguridad;
DROP POLICY IF EXISTS "bitacora_auth_insert" ON public.bitacora_seguridad;
CREATE POLICY "bitacora_auth_select" ON public.bitacora_seguridad FOR SELECT TO authenticated USING (true);
CREATE POLICY "bitacora_auth_insert" ON public.bitacora_seguridad FOR INSERT TO authenticated WITH CHECK (true);
