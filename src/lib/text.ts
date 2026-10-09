// Strips C0/C1 control chars plus zero-width and bidi-override chars (spoofed names shown to members, hidden text in prompts).
export const clean = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g, "");
