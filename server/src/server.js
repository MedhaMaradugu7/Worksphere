require("dotenv").config();

const { PORT } = require("./config/env");
const app = require("./app");
const connectDatabase = require("./config/database");

const startServer = async () => {
  await connectDatabase();

  app.listen(PORT, () => {
    console.log(`WorkSphere API running on port ${PORT}`);
  });
};

startServer();