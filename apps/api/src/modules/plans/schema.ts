import type { CreatePlan } from '@fan/contracts'
import { z } from 'zod'
import { coordinates } from '../../shared/schema.ts'

const dateTime = z.iso.datetime({ offset: true })
const place = z.strictObject({
    placeName: z.string().trim().min(1).max(160),
    address: z.string().max(300).optional(),
    reference: z
        .strictObject({
            provider: z.string().regex(/^[a-z0-9-]{1,64}$/),
            id: z.string().trim().min(1).max(100),
        })
        .optional(),
    coordinates: coordinates.optional(),
})
const timeZone = z
    .string()
    .max(80)
    .refine((zone) => {
        try {
            new Intl.DateTimeFormat('en', { timeZone: zone })
            return true
        } catch {
            return false
        }
    })
export const createPlan = z
    .strictObject({
        title: z.string().trim().min(1).max(100),
        timeZone: timeZone.optional(),
        meetingAt: dateTime.optional(),
        meetingPlace: place.optional(),
        mealAt: dateTime.optional(),
        mealPlace: place.optional(),
        options: z.array(place).max(20).optional(),
        inviteeIds: z.array(z.uuid()).optional(),
    })
    .refine((input) => !input.mealPlace || !input.options?.length) satisfies z.ZodType<CreatePlan>

export const planPhoto = z.instanceof(FormData)

const version = z.int().positive()
export const actionSchema = z.discriminatedUnion('kind', [
    z
        .strictObject({
            kind: z.literal('invite'),
            version,
            userId: z.uuid().optional(),
            inviteeIds: z.array(z.uuid()).min(1).optional(),
        })
        .refine((input) => Boolean(input.userId) !== Boolean(input.inviteeIds)),
    z.strictObject({
        kind: z.literal('respond'),
        version,
        response: z.enum(['accepted', 'declined']),
    }),
    z.strictObject({ kind: z.literal('vote'), version, optionId: z.uuid(), support: z.boolean() }),
    z.strictObject({
        kind: z.literal('transition'),
        version,
        status: z.enum(['discussing', 'completed', 'cancelled', 'archived']),
    }),
    z.strictObject({ kind: z.literal('propose'), version, places: z.array(place).min(1).max(20) }),
    z
        .strictObject({
            kind: z.literal('setSchedule'),
            version,
            timeZone: timeZone.optional(),
            mealAt: dateTime.optional(),
            mealPlace: place.optional(),
            optionId: z.uuid().optional(),
            meetingAt: dateTime.nullable().optional(),
            meetingPlace: place.nullable().optional(),
        })
        .refine((value) => !value.mealPlace || !value.optionId)
        .refine(
            (value) =>
                value.timeZone !== undefined ||
                value.mealAt !== undefined ||
                value.mealPlace !== undefined ||
                value.optionId !== undefined ||
                value.meetingAt !== undefined ||
                value.meetingPlace !== undefined,
        ),
    z
        .strictObject({
            kind: z.literal('confirm'),
            version,
            optionId: z.uuid().optional(),
            mealPlace: place.optional(),
        })
        .refine((input) => Boolean(input.optionId) !== Boolean(input.mealPlace)),
])

export type Action = z.infer<typeof actionSchema>
