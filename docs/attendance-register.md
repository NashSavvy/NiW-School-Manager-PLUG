# School Attendance Register and Terminal Report Calculation

## Purpose

NiW distinguishes the school's instructional-day register from the learner's daily attendance entries. The school-wide register supplies the term denominator; the learner register supplies the number of days attended.

## Source registers

### School_Attendance_Days

A school-authorised officer records each applicable date and whether school operated.

Important fields:

- `School_Attendance_Day_ID`
- `School_ID`, `Academic_Year_ID`, `Term_ID`
- `Attendance_Date`
- `Attendance_Scope_Type` and `Scope_ID`
- `Day_Status`: `OPEN`, `HALF_DAY`, `CLOSED`, `NON_INSTRUCTIONAL`
- `Is_Countable_Day`
- `Scheduled_Session_Count`
- Declaration and update audit fields

### Attendance_Records

Each learner's attendance status is recorded by date and, when enabled, by session. A learner's permanent ID, school ID, class ID, academic year and term are stored with the entry.

## Calculation

`Total School Attendance Days` is the count of distinct applicable dates where the selected day declaration is `OPEN` or `HALF_DAY` and `Is_Countable_Day` is true.

`Number Attended` is the count of distinct applicable learner dates where at least one entry is `PRESENT` or `LATE`.

Scope precedence is:

1. CLASS
2. EDUCATION_LEVEL
3. SCHOOL

A more specific declaration overrides a broader one for the same date. Half-day counts as one attendance day. If multiple sessions are enabled, a learner with more than one attendance record on the same date still contributes only one to Number Attended.

`Attendance Percentage = Number Attended / Total School Attendance Days × 100`.

Absent, excused and unrecorded days are reported separately. An open school day with no learner attendance entry is **unrecorded**, not automatically absent. The register must be reconciled before a report is treated as complete.

## Terminal report fields

Published report snapshots include:

- `Number_Attended`
- `Total_School_Attendance_Days`
- `Attendance_Percentage`
- `Absent_Days`
- `Excused_Days`
- `Unrecorded_Attendance_Days`

The values are calculated from the Learner ID, School ID, Academic Year ID and Term ID and copied into the immutable report publication snapshot. Subsequent corrections must create a controlled new publication/version; an old report is not silently rewritten.

## Operational control

Attendance officers or another authorised school role maintain the school-day register. The application should offer a term calendar view to mark open, half-day, closed and non-instructional dates, support bulk marking of school days, and flag days where the school-day register or class attendance is incomplete.
