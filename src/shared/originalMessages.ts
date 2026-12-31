import { z } from "zod";

export const originalMessages = z.array(
  z
    .object({
      sender: z.string().nullish(),
      sent_date: z.string().nullish(),
      text: z.string(),
    })
    .strict(),
);
