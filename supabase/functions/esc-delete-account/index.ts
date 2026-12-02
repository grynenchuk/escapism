import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const allowedOrigins = new Set([
  'https://escapism.top',
  'https://www.escapism.top',
  'capacitor://localhost',
  'http://localhost',
])
const buckets = [
  'esc-community-files',
  'esc-contest-news-files',
  'esc-group-chat-files',
  'esc-message-files',
  'esc-post-files',
  'esc-profile-covers',
]
const maxFilesPerBucket = 20_000

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? ''
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  })
  if (allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info')
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers })

  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.replace(/^Bearer\s+/i, '').trim()
  if (!token) return new Response(JSON.stringify({ error: 'authentication_required' }), { status: 401, headers })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY')
  if (!supabaseUrl || !serviceKey) return new Response(JSON.stringify({ error: 'server_configuration_error' }), { status: 500, headers })

  const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { data: { user }, error: authError } = await admin.auth.getUser(token)
  if (authError || !user) return new Response(JSON.stringify({ error: 'invalid_session' }), { status: 401, headers })

  try {
    for (const bucket of buckets) {
      const paths: string[] = []
      const walk = async (prefix: string, depth = 0): Promise<void> => {
        if (depth > 8) throw new Error('storage_path_depth_exceeded')
        let offset = 0
        while (true) {
          const { data, error } = await admin.storage.from(bucket).list(prefix, {
            limit: 1000,
            offset,
            sortBy: { column: 'name', order: 'asc' },
          })
          if (error) throw new Error(`storage_list_failed:${bucket}`)
          for (const item of data ?? []) {
            const path = `${prefix}/${item.name}`
            if (item.id == null) await walk(path, depth + 1)
            else paths.push(path)
            if (paths.length > maxFilesPerBucket) throw new Error(`storage_file_limit:${bucket}`)
          }
          if (!data || data.length < 1000) break
          offset += 1000
        }
      }
      await walk(user.id)
      for (let i = 0; i < paths.length; i += 1000) {
        const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 1000))
        if (error) throw new Error(`storage_remove_failed:${bucket}`)
      }
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false)
    if (deleteError) throw new Error('account_delete_failed')
    return new Response(JSON.stringify({ deleted: true }), { status: 200, headers })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'account_delete_failed'
    const status = message.startsWith('storage_file_limit:') ? 413 : 500
    return new Response(JSON.stringify({ error: message }), { status, headers })
  }
})
