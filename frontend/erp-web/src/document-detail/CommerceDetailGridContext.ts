import { createContext } from "react";

/** Only saved sales and purchasing document details opt in, never their lists. */
export const CommerceDetailGridContext = createContext(false);
