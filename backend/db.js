import pkg from "pg";
const { Pool } = pkg;
import "dotenv/config";

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "",
  ssl:
    process.env.NODE_ENV === "production"
      ? { rejectUnauthorized: false }
      : false,
});

export async function initDB() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        name TEXT,
        email TEXT UNIQUE,
        password_hash TEXT
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS timetables (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        filename TEXT,
        uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        raw_text TEXT,
        parsed_json JSONB,
        week_start_date DATE
      );
    `);

    console.log("✅ Database initialized.");
  } catch (err) {
    console.error("❌ DB init failed:", err);
    throw err;
  }
}

export async function createUser({ name, email, password_hash }) {
  const r = await pool.query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id,name,email;`,
    [name, email, password_hash]
  );
  return r.rows[0];
}

export async function findUserByEmail(email) {
  const r = await pool.query(
    `SELECT id, name, email, password_hash FROM users WHERE email=$1;`,
    [email]
  );
  return r.rows[0];
}

export async function saveTimetable({ filename, raw_text, parsed_json, week_start_date, user_id }) {
  const r = await pool.query(
    `INSERT INTO timetables (user_id, filename, raw_text, parsed_json, week_start_date) VALUES ($1,$2,$3,$4,$5) RETURNING id, uploaded_at;`,
    [user_id, filename, raw_text, parsed_json, week_start_date]
  );
  return r.rows[0];
}

export async function getTimetablesByUser(user_id, limit = 100) {
  const r = await pool.query(
    `SELECT id, user_id, filename, uploaded_at, parsed_json, week_start_date FROM timetables WHERE user_id=$1 ORDER BY uploaded_at DESC LIMIT $2;`,
    [user_id, limit]
  );
  return r.rows;
}

// export async function getTimetableByWeek(week, user_id) {
//   const r = await pool.query(
//     `SELECT id, user_id, filename, uploaded_at, parsed_json, week_start_date
//      FROM timetables
//      WHERE user_id = $2
//        AND week_start_date = date_trunc('week', $1::date)::date
//      ORDER BY uploaded_at DESC
//      LIMIT 1;`,
//     [week, user_id]
//   );
//   return r.rows[0];
// }

export async function getTimetableByWeek(user_id) {
  const r = await pool.query(
    `SELECT id, user_id, filename, uploaded_at, parsed_json, week_start_date
     FROM timetables
     WHERE user_id = $1
     ORDER BY uploaded_at DESC
     LIMIT 1;`,
    [user_id]
  );
  return r.rows[0];
}

export async function updateTimetable(id, parsed_json, user_id) {
  const check = await pool.query('SELECT user_id FROM timetables WHERE id=$1', [id]);
  if (!check.rows[0] || check.rows[0].user_id !== user_id) throw new Error('Not authorized');
  const r = await pool.query('UPDATE timetables SET parsed_json = $2 WHERE id = $1 RETURNING id', [id, parsed_json]);
  return r.rows[0];
}
