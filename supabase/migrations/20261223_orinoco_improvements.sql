-- =============================================================================
-- ORINOCO ACCESORIOS — Migración ADITIVA y SIN CAÍDAS (producción en vivo)
-- 100% segura para ejecutar en una base de datos activa:
--   • NO borra tablas, columnas ni registros.
--   • NO sobrescribe tu tasa BCV ni tu nombre de tienda.
--   • NO modifica tus políticas RLS actuales (para no bloquear tu app en vivo).
--   • Las políticas RLS estrictas están aparte en OPCIONAL_rls_estricto.sql
--     para revisarlas y aplicarlas únicamente cuando pruebes la nueva versión.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tablas base (crea solo si no existen; respeta datos existentes)
CREATE TABLE IF NOT EXISTS public.usuarios (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  nombre_completo TEXT NOT NULL,
  es_admin_principal BOOLEAN NOT NULL DEFAULT FALSE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.configuracion (
  id TEXT PRIMARY KEY DEFAULT 'main',
  tasa_bcv NUMERIC(14, 4) NOT NULL DEFAULT 50.00,
  modo_tasa TEXT NOT NULL DEFAULT 'BCV' CHECK (modo_tasa IN ('BCV', 'MAN')),
  ultima_actualizacion_tasa TIMESTAMPTZ DEFAULT NOW(),
  nombre_tienda TEXT NOT NULL DEFAULT 'ORINOCO Accesorios'
);

CREATE TABLE IF NOT EXISTS public.inventario (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo TEXT UNIQUE NOT NULL,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'Accesorios',
  talla TEXT NOT NULL DEFAULT 'Única',
  color TEXT NOT NULL DEFAULT '',
  costo_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  precio_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  stock_minimo INTEGER NOT NULL DEFAULT 2,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ventas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_recibo TEXT UNIQUE NOT NULL,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cliente_nombre TEXT NOT NULL DEFAULT 'Cliente General',
  cliente_telefono TEXT DEFAULT '',
  tipo_venta TEXT NOT NULL DEFAULT 'CONTADO' CHECK (tipo_venta IN ('CONTADO', 'CREDITO')),
  metodo_pago TEXT NOT NULL DEFAULT 'Efectivo ($)',
  subtotal_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  descuento_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  total_bs NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tasa_aplicada NUMERIC(14, 4) NOT NULL DEFAULT 50.00,
  utilidad_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  usuario_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.detalle_ventas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_id UUID NOT NULL REFERENCES public.ventas(id) ON DELETE CASCADE,
  producto_id UUID REFERENCES public.inventario(id) ON DELETE SET NULL,
  nombre_producto TEXT NOT NULL,
  cantidad INTEGER NOT NULL DEFAULT 1,
  precio_unitario_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  costo_unitario_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  subtotal_usd NUMERIC(14, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.creditos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_id UUID REFERENCES public.ventas(id) ON DELETE SET NULL,
  cliente_nombre TEXT NOT NULL,
  cliente_telefono TEXT DEFAULT '',
  cliente_cedula TEXT DEFAULT '',
  monto_total_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  inicial_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  saldo_pendiente_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  num_cuotas INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL DEFAULT 'ACTIVO',
  fecha_inicio TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  usuario_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.cuotas_creditos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credito_id UUID NOT NULL REFERENCES public.creditos(id) ON DELETE CASCADE,
  numero_cuota INTEGER NOT NULL,
  fecha_vencimiento DATE NOT NULL,
  monto_cuota_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  monto_pagado_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'PARCIAL', 'PAGADA', 'VENCIDA'))
);

CREATE TABLE IF NOT EXISTS public.abonos_creditos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  credito_id UUID NOT NULL REFERENCES public.creditos(id) ON DELETE CASCADE,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  monto_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  monto_bs NUMERIC(18, 2) NOT NULL DEFAULT 0,
  tasa_aplicada NUMERIC(14, 4) NOT NULL DEFAULT 50.00,
  metodo_pago TEXT NOT NULL DEFAULT 'Efectivo ($)',
  referencia TEXT DEFAULT '',
  usuario_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.auditorias_fisicas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  producto_id UUID REFERENCES public.inventario(id) ON DELETE SET NULL,
  stock_sistema INTEGER NOT NULL DEFAULT 0,
  stock_fisico INTEGER NOT NULL DEFAULT 0,
  diferencia INTEGER NOT NULL DEFAULT 0,
  observacion TEXT DEFAULT '',
  usuario_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.bitacora_seguridad (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fecha_hora TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  usuario_id UUID REFERENCES public.usuarios(id) ON DELETE SET NULL,
  username TEXT NOT NULL DEFAULT 'sistema',
  modulo TEXT NOT NULL DEFAULT 'Sistema',
  accion TEXT NOT NULL DEFAULT '',
  detalle TEXT DEFAULT ''
);

-- 2. Nuevas columnas no destructivas para las mejoras del sistema unificado
ALTER TABLE public.configuracion
  ADD COLUMN IF NOT EXISTS auto_bcv BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS fecha_bcv TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.ventas
  ADD COLUMN IF NOT EXISTS cliente_cedula TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS moneda_cobro TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS abono_inicial_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS anulada BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS fecha_anulacion TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS motivo_anulacion TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.detalle_ventas
  ADD COLUMN IF NOT EXISTS sku TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS categoria TEXT DEFAULT 'Accesorios',
  ADD COLUMN IF NOT EXISTS talla TEXT DEFAULT 'Única',
  ADD COLUMN IF NOT EXISTS color TEXT DEFAULT '';

ALTER TABLE public.creditos
  ADD COLUMN IF NOT EXISTS numero_recibo TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS frecuencia_dias INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.abonos_creditos
  ADD COLUMN IF NOT EXISTS moneda_cobro TEXT NOT NULL DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS anulado BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.auditorias_fisicas
  ADD COLUMN IF NOT EXISTS codigo_acta TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS impacto_usd NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- Permitir estado 'ANULADO' en creditos.estado solo si los datos actuales son compatibles
DO $$
DECLARE
  c_name TEXT;
  invalid_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO invalid_count
  FROM public.creditos
  WHERE estado NOT IN ('ACTIVO', 'VENCIDO', 'PAGADO', 'ANULADO');

  IF invalid_count = 0 THEN
    FOR c_name IN
      SELECT conname
      FROM pg_constraint
      WHERE conrelid = 'public.creditos'::regclass
        AND contype = 'c'
        AND pg_get_constraintdef(oid) ILIKE '%estado%'
    LOOP
      EXECUTE format('ALTER TABLE public.creditos DROP CONSTRAINT IF EXISTS %I', c_name);
    END LOOP;
    ALTER TABLE public.creditos
      ADD CONSTRAINT creditos_estado_check
      CHECK (estado IN ('ACTIVO', 'VENCIDO', 'PAGADO', 'ANULADO'));
  END IF;
END $$;

-- 3. Registro inicial de configuración (NO sobrescribe tu tasa actual)
INSERT INTO public.configuracion (id, tasa_bcv, modo_tasa, nombre_tienda, auto_bcv)
VALUES ('main', 50.00, 'BCV', 'ORINOCO Accesorios', TRUE)
ON CONFLICT (id) DO NOTHING;

-- 4. Índices de rendimiento
CREATE INDEX IF NOT EXISTS inventario_codigo_idx ON public.inventario (codigo);
CREATE INDEX IF NOT EXISTS ventas_fecha_idx ON public.ventas (fecha DESC);
CREATE INDEX IF NOT EXISTS detalle_ventas_venta_idx ON public.detalle_ventas (venta_id);
CREATE INDEX IF NOT EXISTS creditos_estado_idx ON public.creditos (estado);
CREATE INDEX IF NOT EXISTS creditos_venta_idx ON public.creditos (venta_id);
CREATE INDEX IF NOT EXISTS cuotas_credito_idx ON public.cuotas_creditos (credito_id);
CREATE INDEX IF NOT EXISTS cuotas_vencimiento_idx ON public.cuotas_creditos (fecha_vencimiento);
CREATE INDEX IF NOT EXISTS abonos_credito_idx ON public.abonos_creditos (credito_id);
CREATE INDEX IF NOT EXISTS auditorias_acta_idx ON public.auditorias_fisicas (codigo_acta, fecha DESC);
CREATE INDEX IF NOT EXISTS bitacora_fecha_idx ON public.bitacora_seguridad (fecha_hora DESC);

-- 5. Nota sobre RLS:
--    Esta migración deja intactas tus políticas actuales para no interrumpir
--    tu aplicación en producción. Revisa OPCIONAL_rls_estricto.sql aparte.

-- 6. Publicación en tiempo real (segura si ya estaba agregada)
DO $$
DECLARE
  rt_tbl TEXT;
BEGIN
  FOREACH rt_tbl IN ARRAY ARRAY[
    'configuracion',
    'inventario',
    'ventas',
    'creditos',
    'cuotas_creditos',
    'abonos_creditos',
    'auditorias_fisicas'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt_tbl);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
