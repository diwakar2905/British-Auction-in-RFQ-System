import { z } from 'zod';

function isValidCalendarDate(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoDateMatch) {
    const year = Number(isoDateMatch[1]);
    const month = Number(isoDateMatch[2]);
    const day = Number(isoDateMatch[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }
  return !Number.isNaN(Date.parse(trimmed));
}

export const BritishAuctionConfigInputSchema = z.object({
  triggerWindowMinutes: z
    .number({ invalid_type_error: 'Trigger Window (X) must be a number' })
    .finite('Trigger Window (X) must be a finite number')
    .int('Trigger Window (X) must be a whole number of minutes')
    .positive('Trigger Window (X) must be greater than 0 minutes'),
  extensionDurationMinutes: z
    .number({ invalid_type_error: 'Extension Duration (Y) must be a number' })
    .finite('Extension Duration (Y) must be a finite number')
    .int('Extension Duration (Y) must be a whole number of minutes')
    .positive('Extension Duration (Y) must be greater than 0 minutes'),
  triggerType: z.enum(['BID_RECEIVED', 'ANY_RANK_CHANGE', 'L1_RANK_CHANGE'], {
    errorMap: () => ({
      message: 'Invalid triggerType. Must be BID_RECEIVED, ANY_RANK_CHANGE, or L1_RANK_CHANGE',
    }),
  }),
});

export const CreateRFQSchema = z
  .object({
    referenceId: z.string().trim().min(1, 'Reference ID cannot be empty').max(64).optional(),
    name: z.string().trim().min(1, 'RFQ Name is required').max(255),
    pickupServiceDate: z
      .string()
      .trim()
      .min(1, 'Pickup / Service Date is required')
      .refine(isValidCalendarDate, 'Invalid Pickup / Service Date'),
    bidStartTime: z
      .string()
      .trim()
      .min(1, 'Bid Start Date & Time is required')
      .refine(isValidCalendarDate, 'Invalid Bid Start Date & Time'),
    bidCloseTime: z
      .string()
      .trim()
      .min(1, 'Bid Close Date & Time is required')
      .refine(isValidCalendarDate, 'Invalid Bid Close Date & Time'),
    forcedBidCloseTime: z
      .string()
      .trim()
      .min(1, 'Forced Bid Close Date & Time is required')
      .refine(isValidCalendarDate, 'Invalid Forced Bid Close Date & Time'),
    isBritishAuction: z.boolean().optional().default(true),
    config: BritishAuctionConfigInputSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const startMs = Date.parse(data.bidStartTime);
    const closeMs = Date.parse(data.bidCloseTime);
    const forcedMs = Date.parse(data.forcedBidCloseTime);

    if (closeMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bidCloseTime'],
        message: 'Bid Close Date & Time must be strictly later than Bid Start Date & Time',
      });
    }

    if (forcedMs <= closeMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['forcedBidCloseTime'],
        message: 'Forced Bid Close Date & Time must always be strictly greater than Bid Close Time',
      });
    }
  });

export const SubmitQuoteSchema = z
  .object({
    carrierName: z.string().trim().min(1, 'Carrier Name is required').max(255),
    freightCharges: z
      .number({ invalid_type_error: 'Freight charges must be a number' })
      .finite('Freight charges must be a finite number')
      .nonnegative('Freight charges cannot be negative'),
    originCharges: z
      .number({ invalid_type_error: 'Origin charges must be a number' })
      .finite('Origin charges must be a finite number')
      .nonnegative('Origin charges cannot be negative'),
    destinationCharges: z
      .number({ invalid_type_error: 'Destination charges must be a number' })
      .finite('Destination charges must be a finite number')
      .nonnegative('Destination charges cannot be negative'),
    transitTimeDays: z
      .number({ invalid_type_error: 'Transit time must be a number' })
      .finite('Transit time must be a finite number')
      .int('Transit time must be a whole number of days')
      .positive('Transit time must be at least 1 day'),
    validityOfQuote: z
      .string()
      .trim()
      .min(1, 'Validity of Quote is required')
      .refine(isValidCalendarDate, 'Invalid quote validity date'),
  })
  .refine((data) => data.freightCharges + data.originCharges + data.destinationCharges > 0, {
    message: 'Total quote amount must be greater than zero',
    path: ['freightCharges'],
  });

export const SimulateTimerSchema = z.object({
  minutesFromNow: z
    .number({ invalid_type_error: 'minutesFromNow must be a number' })
    .finite('minutesFromNow must be a finite number')
    .positive('minutesFromNow must be greater than 0')
    .max(1440, 'minutesFromNow cannot exceed 1440 minutes'),
});

export function formatZodError(error: z.ZodError): string {
  return error.errors.map((e) => e.message).join('; ');
}
