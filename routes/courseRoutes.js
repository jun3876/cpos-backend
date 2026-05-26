const express = require("express");
const router = express.Router();

const getConnection = require("../db/db");

router.get("/courses", async (req, res) => {
  let connection;

  try {
    connection = await getConnection();

    const result = await connection.execute(
      `SELECT * FROM courses`
    );

    res.json(result.rows);
  } catch (err) {
    console.log(err);

    res.status(500).json({
      message: "서버 오류",
    });
  } finally {
    if (connection) {
      await connection.close();
    }
  }
});

module.exports = router;