const jwt = require("jsonwebtoken");
const express = require("express");
const cors = require("cors");
const oracledb = require("oracledb");
const connectDB = require("./db/oracle");

const app = express();

app.use(cors({
  origin: [
    "http://localhost:3000",
    "https://paichaicpos.vercel.app"
  ],
  credentials: true
}));
app.use(express.json());

/* 기본 확인 */
app.get("/", (req, res) => {
  res.send("서버 실행중");
});

/* 강의 조회 */
app.get("/api/courses", async (req, res) => {

  let connection;

  try {

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        l.lec_id,
        l.lec_name,
        l.credit,
        s.division,
        s.lec_time,
        s.max_capacity,
        s.cur_capacity,
        s.lec_room,
        p.professor_name
      FROM lecture l
      JOIN lec_schedule s
        ON l.lec_id = s.lec_id
      LEFT JOIN professor p
        ON s.professor_id = p.professor_id
      ORDER BY l.lec_name
      `,
      [],
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    res.json(result.rows);

  } catch (err) {

    console.log(err);

    res.status(500).json({
      message: "DB 오류",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 로그인 */
app.post("/api/login", async (req, res) => {

  let connection;

  try {

    console.log("요청 데이터:", req.body);

    const student_id = String(req.body.student_id).trim();
    const password = String(req.body.password).trim();

    console.log("입력 학번:", student_id);
    console.log("입력 비밀번호:", password);

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        s.student_id,
        s.student_name,
        s.password,
        s.student_level,
        s.professor_id,
        m.department
      FROM student s
      LEFT JOIN major m
        ON s.major_id = m.major_id
      WHERE TRIM(s.student_id) = :student_id
      `,
      {
        student_id: student_id
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    console.log("조회 결과:", result.rows);

    /* 학번 없음 */
    if (result.rows.length === 0) {

      return res.status(401).json({
        success: false,
        message: "학번이 존재하지 않습니다.",
      });

    }

    const student = result.rows[0];

    console.log("학생 정보:", student);

    /* 비밀번호 틀림 */
    if (String(student.PASSWORD).trim() != password) {

      return res.status(401).json({
        success: false,
        message: "비밀번호가 틀렸습니다.",
      });

    }

    /* 관리자 여부 */
    const isAdmin = student.PROFESSOR_ID ? true : false;

    /* JWT 생성 */
    const token = jwt.sign(
      {
        student_id: student.STUDENT_ID,
        isAdmin: isAdmin,
      },
      "course_secret_key",
      {
        expiresIn: "7d",
      }
    );

    /* 성공 */
    res.json({
      success: true,

      token,

      student: {
        student_id: student.STUDENT_ID,
        student_name: student.STUDENT_NAME,
        student_level: student.STUDENT_LEVEL,
        department: student.DEPARTMENT,
        isAdmin: isAdmin,
      },
    });

  } catch (err) {

    console.log("로그인 오류:", err);

    res.status(500).json({
      success: false,
      message: "DB 오류",
      error: err.message,
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강 꾸러미 조회 */
app.get("/api/wishlist/:student_id", async (req, res) => {

  let connection;

  try {

    const student_id = req.params.student_id;

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        w.student_id,
        w.lec_id,
        w.division,
        l.lec_name,
        l.credit,
        s.lec_time,
        s.lec_room,
        p.professor_name
      FROM wishlist w
      JOIN lecture l
        ON w.lec_id = l.lec_id
      JOIN lec_schedule s
        ON w.lec_id = s.lec_id
        AND w.division = s.division
      LEFT JOIN professor p
        ON s.professor_id = p.professor_id
      WHERE w.student_id = :student_id
      `,
      {
        student_id,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    res.json(result.rows);

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "꾸러미 조회 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강 꾸러미 추가 */
app.post("/api/wishlist", async (req, res) => {

  let connection;

  try {

    const { student_id, lec_id, division } = req.body;

    connection = await connectDB();

    /* 이미 담았는지 확인 */
    const exists = await connection.execute(
      `
      SELECT *
      FROM wishlist
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    if (exists.rows.length > 0) {

      return res.status(400).json({
        success: false,
        message: "이미 담긴 과목입니다.",
      });

    }

    /* 꾸러미 저장 */
    await connection.execute(
      `
      INSERT INTO wishlist (
        student_id,
        lec_id,
        division
      )
      VALUES (
        :student_id,
        :lec_id,
        :division
      )
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: true,
      }
    );

    res.json({
      success: true,
      message: "수강 꾸러미 추가 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "꾸러미 추가 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강 꾸러미 삭제 */
app.delete("/api/wishlist", async (req, res) => {

  let connection;

  try {

    const { student_id, lec_id, division } = req.body;

    connection = await connectDB();

    await connection.execute(
      `
      DELETE FROM wishlist
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: true,
      }
    );

    res.json({
      success: true,
      message: "수강 꾸러미 삭제 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "꾸러미 삭제 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강신청 */
app.post("/api/enroll", async (req, res) => {

  let connection;

  try {

    const { student_id, lec_id, division } = req.body;

    connection = await connectDB();

    /* 이미 신청했는지 확인 */
    const exists = await connection.execute(
      `
      SELECT *
      FROM enrollment
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    if (exists.rows.length > 0) {

      return res.status(400).json({
        success: false,
        message: "이미 신청한 과목입니다.",
      });

    }

    /* 정원 확인 */
    const capacity = await connection.execute(
      `
      SELECT
        max_capacity,
        cur_capacity
      FROM lec_schedule
      WHERE lec_id = :lec_id
      AND division = :division
      `,
      {
        lec_id,
        division,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    const course = capacity.rows[0];

    if (!course) {

      return res.status(404).json({
        success: false,
        message: "강의가 존재하지 않습니다.",
      });

    }

    if (course.CUR_CAPACITY >= course.MAX_CAPACITY) {

      return res.status(400).json({
        success: false,
        message: "정원이 초과되었습니다.",
      });

    }

    /* 수강신청 저장 */
    await connection.execute(
      `
      INSERT INTO enrollment (
        student_id,
        lec_id,
        division
      )
      VALUES (
        :student_id,
        :lec_id,
        :division
      )
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: false,
      }
    );

    /* 현재 인원 증가 */
    await connection.execute(
      `
      UPDATE lec_schedule
      SET cur_capacity = cur_capacity + 1
      WHERE lec_id = :lec_id
      AND division = :division
      `,
      {
        lec_id,
        division,
      },
      {
        autoCommit: false,
      }
    );

    await connection.commit();

    res.json({
      success: true,
      message: "수강신청 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "수강신청 실패",
      error: err.message,
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 신청 내역 조회 */
app.get("/api/enrollment/:student_id", async (req, res) => {

  let connection;

  try {

    const student_id = req.params.student_id;

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        e.student_id,
        e.lec_id,
        e.division,
        e.enroll_date,
        l.lec_name,
        l.credit,
        s.lec_time,
        s.lec_room,
        p.professor_name
      FROM enrollment e
      JOIN lecture l
        ON e.lec_id = l.lec_id
      JOIN lec_schedule s
        ON e.lec_id = s.lec_id
        AND e.division = s.division
      LEFT JOIN professor p
        ON s.professor_id = p.professor_id
      WHERE e.student_id = :student_id
      `,
      {
        student_id,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    res.json(result.rows);

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "신청 내역 조회 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강 취소 */
app.delete("/api/enrollment", async (req, res) => {

  let connection;

  try {

    const { student_id, lec_id, division } = req.body;

    connection = await connectDB();

    /* 신청 삭제 */
    await connection.execute(
      `
      DELETE FROM enrollment
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: false,
      }
    );

    /* 수강꾸러미 조회 */
app.get("/api/wishlist/:student_id", async (req, res) => {

  let connection;

  try {

    const student_id = req.params.student_id;

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        w.student_id,
        w.lec_id,
        w.division,
        l.lec_name,
        l.credit,
        l.lec_level,
        l.lec_category,
        s.lec_time,
        p.professor_name
      FROM wishlist w
      JOIN lecture l
        ON w.lec_id = l.lec_id
      JOIN lec_schedule s
        ON w.lec_id = s.lec_id
       AND w.division = s.division
      LEFT JOIN professor p
        ON s.professor_id = p.professor_id
      WHERE w.student_id = :student_id
      `,
      {
        student_id,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    res.json(result.rows);

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "수강꾸러미 조회 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

    /* 현재 인원 감소 */
    await connection.execute(
      `
      UPDATE lec_schedule
      SET cur_capacity = cur_capacity - 1
      WHERE lec_id = :lec_id
      AND division = :division
      `,
      {
        lec_id,
        division,
      },
      {
        autoCommit: false,
      }
    );

    await connection.commit();

    res.json({
      success: true,
      message: "수강취소 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "수강취소 실패",
      error: err.message,
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강꾸러미 추가 */
app.post("/api/wishlist", async (req, res) => {

  let connection;

  try {

    const {
      student_id,
      lec_id,
      division
    } = req.body;

    connection = await connectDB();

    /* 중복 체크 */
    const exists = await connection.execute(
      `
      SELECT *
      FROM wishlist
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    if (exists.rows.length > 0) {

      return res.status(400).json({
        success: false,
        message: "이미 담긴 과목입니다.",
      });

    }

    await connection.execute(
      `
      INSERT INTO wishlist (
        student_id,
        lec_id,
        division
      )
      VALUES (
        :student_id,
        :lec_id,
        :division
      )
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: true,
      }
    );

    res.json({
      success: true,
      message: "수강꾸러미 추가 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "추가 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 내 수강신청 조회 */
app.get("/api/enrollment/:student_id", async (req, res) => {

  let connection;

  try {

    const { student_id } = req.params;

    connection = await connectDB();

    const result = await connection.execute(
      `
      SELECT
        e.student_id,
        e.lec_id,
        e.division,
        l.lec_name,
        l.credit,
        l.lec_level,
        s.lec_time,
        p.professor_name
      FROM enrollment e

      JOIN lecture l
        ON e.lec_id = l.lec_id

      JOIN lec_schedule s
        ON e.lec_id = s.lec_id
        AND e.division = s.division

      LEFT JOIN professor p
        ON s.professor_id = p.professor_id

      WHERE e.student_id = :student_id
      `,
      {
        student_id,
      },
      {
        outFormat: oracledb.OUT_FORMAT_OBJECT,
      }
    );

    res.json(result.rows);

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "수강신청 조회 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});

/* 수강꾸러미 삭제 */
app.delete("/api/wishlist", async (req, res) => {

  let connection;

  try {

    const {
      student_id,
      lec_id,
      division
    } = req.body;

    connection = await connectDB();

    await connection.execute(
      `
      DELETE FROM wishlist
      WHERE student_id = :student_id
      AND lec_id = :lec_id
      AND division = :division
      `,
      {
        student_id,
        lec_id,
        division,
      },
      {
        autoCommit: true,
      }
    );

    res.json({
      success: true,
      message: "삭제 완료",
    });

  } catch (err) {

    console.log(err);

    res.status(500).json({
      success: false,
      message: "삭제 실패",
    });

  } finally {

    if (connection) {
      await connection.close();
    }

  }

});
/* 서버 실행 */
app.listen(5000, () => {
  console.log("서버 실행중");
});