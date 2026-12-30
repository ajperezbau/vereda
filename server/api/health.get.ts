export default defineEventHandler((event) => {
  const config = useRuntimeConfig(event)
  return {
    ok: true,
    name: config.public.appName,
    version: config.public.version
  }
})
