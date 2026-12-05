import { createServer } from 'vite'

process.env.VITE_DEV_API_TARGET = 'https://reserve-a-room-d4g774yxc0f7eca31-1543181594.ap-shanghai.app.tcloudbase.com'
const server = await createServer({ server: { host: '127.0.0.1' } })
await server.listen()
server.printUrls()
