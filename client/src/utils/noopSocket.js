export function io() {
  throw new Error('socket.io-client is disabled in cloudflare mode')
}
