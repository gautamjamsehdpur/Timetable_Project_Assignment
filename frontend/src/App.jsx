import React, { useEffect, useState } from "react";
import "./styles.css";

const API_BASE = "http://localhost:5000";

const SUBJECT_COLORS = {
  RWI: "#FF69B4",
  Maths: "#9370DB",
  English: "#1E90FF",
  Science: "#32CD32",
  History: "#FFD700",
  Music: "#FF8C00",
  Computing: "#00CED1",
  Lunch: "#F0E68C",
  Break: "#FFFACD",
  PHSE: "#A0522D"
};

function getColor(title="") {
  const key = Object.keys(SUBJECT_COLORS).find(k => title.toLowerCase().includes(k.toLowerCase()));
  return key ? SUBJECT_COLORS[key] : "#E0E0E0";
}

export default function App(){
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [view, setView] = useState(token ? "timetable" : "auth");
  const [authMode, setAuthMode] = useState("login");
  const [weeks, setWeeks] = useState([]);
  const [weekIndex, setWeekIndex] = useState(0);
  const [timetable, setTimetable] = useState(null);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(()=> {
    if (token) {
      fetchWeeks();
    } else {
      setTimetable(null);
    }
    // eslint-disable-next-line
  }, [token]);

  async function fetchWeeks(){
    try {
      const res = await fetch(`${API_BASE}/api/weeks`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.weeks && data.weeks.length>0){
        setWeeks(data.weeks);
        setWeekIndex(0);
        await loadWeek(data.weeks[0]);
      } else {
        setWeeks([]);
        setTimetable({
          header: {},
          days: [
            { day: "Monday", events: [] },
            { day: "Tuesday", events: [] },
            { day: "Wednesday", events: [] },
            { day: "Thursday", events: [] },
            { day: "Friday", events: [] }
          ]
        });
      }
    } catch (err) {
      console.error("fetchWeeks err:", err);
    }
  }

  async function loadWeek(date){
    try {
      const res = await fetch(`${API_BASE}/api/week/${date}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.found) {
        const parsed = data.timetable.parsed_json || data.timetable;
        setTimetable(parsed);
      } else {
        setTimetable({
          header: {},
          days: [
            { day: "Monday", events: [] },
            { day: "Tuesday", events: [] },
            { day: "Wednesday", events: [] },
            { day: "Thursday", events: [] },
            { day: "Friday", events: [] }
          ]
        });
      }
    } catch (err) {
      console.error("loadWeek err:", err);
    }
  }

  async function handleAuth(e) {
    e.preventDefault();
    const form = e.target;
    const body = { email: form.email.value, password: form.password.value, name: form.name?.value || "" };
    const res = await fetch(`${API_BASE}/api/${authMode}`, {
      method: "POST",
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (data.token) {
      localStorage.setItem("token", data.token);
      setToken(data.token);
      setView("timetable");
    } else {
      alert(data.error || "Auth failed");
    }
  }

  async function handleUpload(e){
    e.preventDefault();
    if (!file) return alert("Choose file");
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const weekDate = weeks[weekIndex] || (new Date().toISOString().split("T")[0]);
      fd.append("week_start_date", weekDate);
      const res = await fetch(`${API_BASE}/api/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      const data = await res.json();
      if (data.success) {
        alert("Uploaded");
        await fetchWeeks();
      } else {
        alert("Upload failed: " + (data.error||"unknown"));
      }
    } catch (err) {
      alert("Upload failed: " + err);
    } finally {
      setLoading(false);
    }
  }

  function handleDragStart(e, dayIndex, eventIndex) {
    e.dataTransfer.setData("sourceDay", dayIndex);
    e.dataTransfer.setData("sourceEvent", eventIndex);
  }
  function handleDrop(e, targetDay) {
    const sd = parseInt(e.dataTransfer.getData("sourceDay"));
    const se = parseInt(e.dataTransfer.getData("sourceEvent"));
    if (isNaN(sd) || isNaN(se)) return;
    const newDays = [...timetable.days];
    const [moved] = newDays[sd].events.splice(se,1);
    newDays[targetDay].events.push(moved);
    setTimetable({...timetable, days: newDays});
  }

  function addBlock(dayIndex){
    const newBlock = { start: "09:00", end:"09:30", title: "New Event", notes:"" };
    const newDays = [...timetable.days];
    newDays[dayIndex].events.push(newBlock);
    setTimetable({...timetable, days: newDays});
  }

  if (view === "auth") {
    return (
      <div className="auth-container">
        <form className="auth-form" onSubmit={handleAuth}>
          <h2>{authMode==="login"?"Login":"Register"}</h2>
          {authMode==="register" && <input name="name" placeholder="Name" required />}
          <input name="email" placeholder="Email" required />
          <input name="password" type="password" placeholder="Password" required />
          <button type="submit">{authMode==="login"?"Login":"Register"}</button>
          <p className="switch-auth" onClick={()=>setAuthMode(authMode==="login"?"register":"login")}>
            {authMode==="login"?"Need an account? Register":"Have an account? Login"}
          </p>
        </form>
      </div>
    );
  }

  if (!timetable) {
    return <div className="loading"><h2>Loading timetable...</h2></div>;
  }

  return (
    <div className="page">
      <header className="header-bar">
        <h1>{timetable.header?.schoolName || "Timetable"}</h1>
        <div className="week-nav">
          <button onClick={()=>{ if (weeks.length>0){ const ni=Math.min(weekIndex+1,weeks.length-1); setWeekIndex(ni); loadWeek(weeks[ni]); } }}>◀ Prev</button>
          <button onClick={()=>{ if (weeks.length>0){ const ni=Math.max(0,weekIndex-1); setWeekIndex(ni); loadWeek(weeks[ni]); } }}>Next ▶</button>
        </div>
        <div style={{display:'flex',gap:8,alignItems:'center'}}>
          <input type="file" onChange={e=>setFile(e.target.files[0])} />
          <button onClick={handleUpload} disabled={loading}>{loading?"Uploading...":"Upload"}</button>
        </div>
      </header>

      <div className="header-info">
        <p><strong>Class:</strong> {timetable.header?.class || "-"}</p>
        <p><strong>Term:</strong> {timetable.header?.term || "-"}</p>
        <p><strong>Teacher:</strong> {timetable.header?.teacher || "-"}</p>
      </div>

      <div className="timetable-grid">
        <div className="time-column">
          {["8:00", "8:30","9:00","9:30","10:00","10:30","11:00","11:30","12:00","12:30","13:00","13:30","14:00","14:30","15:00"].map(t=>(
            <div key={t} className="time-slot">{t}</div>
          ))}
        </div>

        {timetable.days.map((day,i)=>(
          <div key={day.day} className="day-column" onDragOver={e=>e.preventDefault()} onDrop={e=>handleDrop(e,i)}>
            <div className="day-header">{day.day}</div>
            <div className="day-events">
              {day.events.map((ev,idx)=>(
                <div key={idx} className="event-card" draggable onDragStart={e=>handleDragStart(e,i,idx)} style={{borderLeftColor:getColor(ev.title)}}>
                  <div className="event-time">{ev.start} - {ev.end}</div>
                  <div className="event-title">{ev.title}</div>
                </div>
              ))}
            </div>
            <button className="add-btn" onClick={()=>addBlock(i)}>+</button>
          </div>
        ))}
      </div>
    </div>
  );
}
