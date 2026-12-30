#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const DEFAULT_PORT = 4317
const HOST = '127.0.0.1'
const AGENTS = ['opencode', 'cursor']

const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR
const paint = (code, text) => (COLOR ? `\u001B[${code}m${text}\u001B[0m` : text)
const bold = text => paint('1', text)
const dim = text => paint('2', text)
const red = text => paint('31', text)
const green = text => paint('32', text)
const yellow = text => paint('33', text)
const cyan = text => paint('36', text)

function help() {
  return `${bold(`${pkg.name} ${pkg.version}`)} — tour local de PRs de GitHub

${bold('Uso')}
  ${pkg.name} [opciones]

${bold('Opciones')}
  --port <n>        Puerto local (por defecto ${DEFAULT_PORT}). El estado del navegador es por origen.
  --no-open         No abrir el navegador automáticamente.
  --agent <nombre>  Agente para generar guías: ${AGENTS.join(', ')} (por defecto opencode).
  --model <id>      Modelo opcional para el agente (provider/model#variant).
  --version, -v     Muestra la versión y sale.
  --help, -h        Muestra esta ayuda y sale.

${bold('Entorno')}
  VEREDA_PORT, VEREDA_AGENT, VEREDA_MODEL  Valores por defecto para las opciones anteriores.
`
}

export function parseArgs(argv, env = process.env) {
  const opts = {
    port: Number.parseInt(env.VEREDA_PORT ?? '', 10) || DEFAULT_PORT,
    portExplicit: Boolean(env.VEREDA_PORT),
    open: true,
    agent: env.VEREDA_AGENT || 'opencode',
    model: env.VEREDA_MODEL || undefined,
    version: false,
    help: false
  }

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const next = () => {
      const value = argv[++i]
      if (value === undefined || value.startsWith('--')) throw new Error(`Falta el valor para ${arg}`)
      return value
    }
    switch (arg) {
      case '--port':
      case '-p':
        opts.port = Number.parseInt(next(), 10)
        opts.portExplicit = true
        break
      case '--no-open':
        opts.open = false
        break
      case '--agent':
        opts.agent = next()
        break
      case '--model':
        opts.model = next()
        break
      case '--version':
      case '-v':
        opts.version = true
        break
      case '--help':
      case '-h':
        opts.help = true
        break
      default:
        if (arg.startsWith('--port=')) {
          opts.port = Number.parseInt(arg.slice('--port='.length), 10)
          opts.portExplicit = true
        } else if (arg.startsWith('--agent=')) {
          opts.agent = arg.slice('--agent='.length)
        } else if (arg.startsWith('--model=')) {
          opts.model = arg.slice('--model='.length)
        } else {
          throw new Error(`Opción desconocida: ${arg}`)
        }
    }
  }

  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) {
    throw new Error('El puerto debe ser un entero entre 1 y 65535')
  }
  if (!AGENTS.includes(opts.agent)) {
    throw new Error(`Agente no soportado: ${opts.agent} (opciones: ${AGENTS.join(', ')})`)
  }
  return opts
}

function isPortFree(port, host) {
  return new Promise((resolvePromise) => {
    const server = createServer()
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE' || error.code === 'EACCES') resolvePromise(false)
      else resolvePromise(false)
    })
    server.once('listening', () => {
      server.close(() => resolvePromise(true))
    })
    server.listen(port, host)
  })
}

function openBrowser(url) {
  let command
  let args
  if (process.platform === 'darwin') {
    command = 'open'
    args = [url]
  } else if (process.platform === 'win32') {
    command = 'cmd'
    args = ['/c', 'start', '', url]
  } else {
    command = 'xdg-open'
    args = [url]
  }
  try {
    const child = spawn(command, args, { stdio: 'ignore', detached: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    // si no se puede abrir el navegador, el usuario siempre tiene la URL impresa
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function waitForHealth(baseUrl, child, timeoutMs = 30_000) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) return false
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) })
      if (res.ok) return true
    } catch {
      // el servidor aún no escucha
    }
    await sleep(150)
  }
  return false
}

async function printPreflight(baseUrl) {
  try {
    const res = await fetch(`${baseUrl}/api/preflight`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const result = await res.json()
    console.log()
    console.log(result.ok ? green('Preflight: todo listo') : red('Preflight: hay problemas'))
    for (const check of result.checks) {
      const mark = check.status === 'ok' ? green('✔') : check.status === 'warn' ? yellow('!') : red('✖')
      const version = check.version ? dim(` ${check.version}`) : ''
      console.log(`  ${mark} ${check.label}${version}`)
      if (check.detail) console.log(`      ${dim(check.detail)}`)
      if (check.help && check.status !== 'ok') console.log(`      ${cyan('→')} ${check.help}`)
    }
    if (!result.ok) {
      console.log(dim('  El servidor sigue en marcha; puedes revisar el estado en la UI.'))
    }
    console.log()
  } catch (error) {
    console.log(yellow(`No se pudo obtener el preflight: ${error.message}`))
  }
}

async function main() {
  let opts
  try {
    opts = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(red(`✖ ${error.message}`))
    console.error(dim(`Prueba: ${pkg.name} --help`))
    process.exit(2)
  }

  if (opts.help) {
    console.log(help())
    return
  }
  if (opts.version) {
    console.log(pkg.version)
    return
  }

  console.log(`${bold(pkg.name)} ${dim(`v${pkg.version}`)}`)

  const serverEntry = join(ROOT, '.output', 'server', 'index.mjs')
  if (!existsSync(serverEntry)) {
    console.error(red('✖ No se encontró la build (.output/server/index.mjs).'))
    console.error(`  Ejecuta ${bold('pnpm build')} y vuelve a lanzar ${pkg.name}.`)
    process.exit(1)
  }

  const free = await isPortFree(opts.port, HOST)
  if (!free) {
    console.error(red(`✖ El puerto ${opts.port} está ocupado.`))
    console.error(`  Cierra lo que lo esté usando o arranca con ${bold(`--port ${opts.port + 1}`)}.`)
    if (!opts.portExplicit) {
      console.error(yellow('  Aviso: el progreso y los borradores viven en el navegador por origen; con otro puerto no verás el estado anterior.'))
    }
    process.exit(1)
  }

  const url = `http://localhost:${opts.port}`
  const child = spawn(process.execPath, [serverEntry], {
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...process.env,
      HOST,
      PORT: String(opts.port),
      NITRO_HOST: HOST,
      NITRO_PORT: String(opts.port),
      VEREDA_AGENT: opts.agent,
      VEREDA_MODEL: opts.model ?? ''
    }
  })

  let stopping = false
  const stop = (signal = 'SIGTERM') => {
    if (stopping) return
    stopping = true
    if (child.exitCode === null) child.kill(signal)
  }
  process.on('SIGINT', () => stop('SIGINT'))
  process.on('SIGTERM', () => stop('SIGTERM'))
  child.on('exit', (code, signal) => {
    if (stopping) process.exit(0)
    if (signal) process.exit(1)
    process.exit(code ?? 0)
  })

  const ready = await waitForHealth(url, child)
  if (!ready) {
    console.error(red('✖ El servidor no respondió a tiempo.'))
    stop()
    process.exit(1)
  }

  console.log(`  ${green('➜')} Servidor en ${bold(url)}`)
  await printPreflight(url)

  if (opts.open) {
    openBrowser(url)
    console.log(dim(`  Abriendo ${url} en el navegador…`))
  } else {
    console.log(dim('  Abre la URL en tu navegador (--no-open activo).'))
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(red(`✖ ${error?.stack ?? error}`))
    process.exit(1)
  })
}
