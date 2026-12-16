import { setWasmUrl } from "@lottiefiles/dotlottie-react";

// The web Lottie player needs a WASM renderer. Serve our own copy (public/lottie, from
// @lottiefiles/dotlottie-web) instead of pulling it from a third-party CDN at runtime.
setWasmUrl("/lottie/dotlottie-player.wasm");
