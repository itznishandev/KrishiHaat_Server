import app from "./src/app.js";
import { config } from "./src/config/env.js";
import { connectDB } from "./src/config/db.js";

if (!process.env.VERCEL) {
  connectDB()
    .then(() => {
      app.listen(config.port, () => {
        console.log(
          `[KrishiHaat Server] Listening on http://localhost:${config.port} (${config.nodeEnv})`
        );
      });
    })
    .catch((err) => {
      console.error("[KrishiHaat Startup Error]", err.message);
      process.exit(1);
    });
}

export default app;
