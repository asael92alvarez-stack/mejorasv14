# Guía segura sin caídas: Supabase + GitHub + Vercel

Esta guía está pensada para actualizar tu proyecto **ya en producción** sin interrumpir ni sobrescribir tu app actual.

## 1. Respaldo previo (2 minutos)
1. En **GitHub**, crea una rama nueva de respaldo o verifica tu último commit estable en `main`.
2. En **Supabase**, haz una copia rápida (Backup / exportación CSV de tus tablas principales en **Table Editor**).

## 2. Base de datos aditiva (cero impacto en tu app actual)
1. Abre **Supabase → SQL Editor → New query**.
2. Ejecuta **únicamente** `supabase/migrations/20261223_orinoco_improvements.sql`:
   - Solo agrega columnas nuevas opcionales (`ADD COLUMN IF NOT EXISTS`) con valores por defecto.
   - No borra datos, no sobrescribe tu tasa BCV ni cambia tus políticas RLS actuales.
   - Tu app actual seguirá funcionando exactamente igual antes y después de correrlo.
3. **No ejecutes** `OPCIONAL_rls_estricto.sql` hasta confirmar cómo inicia sesión tu app actual y probarlo primero.

## 3. Probar las mejoras en una rama aparte (sin tocar `main`)
1. Crea una rama nueva en GitHub (por ejemplo: `mejoras-v14`).
2. **Importante**: si tu carpeta `src/` actual en GitHub tiene ajustes propios que no están aquí, compártela o compárala antes de reemplazarla para no perder nada.
3. Al subir la rama `mejoras-v14` a GitHub, **Vercel** generará automáticamente una **URL de vista previa (Preview)** separada de tu dominio principal.
4. En **Vercel → Settings → Environment Variables**, confirma que estén definidas `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (nunca subas `.env` a GitHub).
5. Prueba la URL Preview con calma: ventas, abonos, créditos, inventario, PDF y sincronización.

## 4. Pasar a producción solo cuando todo esté verificado
- Si la URL Preview funciona perfecto, haz **Merge** de `mejoras-v14` a `main` en GitHub.
- Si algo no te convence, en Vercel puedes volver al despliegue anterior en un solo clic (**Instant Rollback**).
