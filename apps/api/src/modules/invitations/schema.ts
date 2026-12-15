import { z } from 'zod'

export const invitationToken = z
    .string()
    .transform((value) => value.split('.'))
    .pipe(z.tuple([z.uuid(), z.uuid()]))
