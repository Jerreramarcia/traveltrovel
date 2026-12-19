import base, { mobileNoRawFetch } from "@app/config/eslint";

export default [{ ignores: ["android/", "ios/"] }, ...base, ...mobileNoRawFetch];
