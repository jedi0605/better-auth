import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { toNodeHandler } from 'better-auth/node'
import { auth } from './auth.js'
import meRouter from './routes/me.js'
import clinicsRouter from './routes/clinics.js'
import invitationsRouter from './routes/invitations.js'
import providersRouter from './routes/providers.js'
import usersRouter from './routes/users.js'

const app = express()
const PORT = process.env.PORT ?? 3000

const allowedOrigins = new Set(
  [process.env.FRONTEND_URL, process.env.FRONTEND_URL?.replace('localhost', '127.0.0.1')].filter(Boolean)
)
app.use(cors({
  origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin)),
  credentials: true,
}))

app.use(express.json())

app.use((req, _res, next) => {
  console.log('[req]', req.method, req.url)
  next()
})

app.all('/api/auth/*path', toNodeHandler(auth))

app.use(meRouter)
app.use(clinicsRouter)
app.use(invitationsRouter)
app.use(providersRouter)
app.use(usersRouter)

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
})
