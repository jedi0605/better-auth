declare global {
  namespace Express {
    interface Request {
      user: {
        id: string
        name: string
        email: string | null
        emailVerified: boolean
        image: string | null
        createdAt: Date
        updatedAt: Date
      }
    }
  }
}

export {}
