const oracledb = require("oracledb");
oracledb.autoCommit = true;

const dbConfig = {
  user: "cpos",
  password: "1234",
  connectString: "localhost/XE",
};

async function connectDB() {
  try {
    const connection = await oracledb.getConnection(dbConfig);

    console.log("Oracle 연결 성공");

    return connection;
  } catch (err) {
    console.error(err);
  }
}

module.exports = connectDB;