# วิธีติดตั้ง SecureExam สำหรับทดลองใช้งาน

## โปรแกรมที่ต้องติดตั้ง

1. Node.js 20 LTS
2. PostgreSQL (จำ Username, Password และ Port ที่ตั้งไว้)

ตรวจสอบ Node.js ใน PowerShell:

```powershell
node --version
npm --version
```

## ตั้งค่าฐานข้อมูล

สร้างฐานข้อมูลชื่อ `secureexam` ผ่าน pgAdmin หรือ SQL Shell:

```sql
CREATE DATABASE secureexam;
```

คัดลอก `apps/server/.env.example` เป็น `apps/server/.env` แล้วแก้ค่าหลัก:

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/secureexam?schema=public"
JWT_ACCESS_SECRET="ใส่ข้อความสุ่มอย่างน้อย 32 ตัวอักษร"
JWT_REFRESH_SECRET="ใส่ข้อความสุ่มอีกชุดอย่างน้อย 32 ตัวอักษร"
BOOTSTRAP_ADMIN_EMAIL="admin@secureexam.local"
BOOTSTRAP_ADMIN_PASSWORD="ตั้งรหัสผ่านอย่างน้อย 12 ตัวอักษร"
```

หาก Password มีอักขระพิเศษ ให้ URL encode เช่น `@` เป็น `%40` และ `#` เป็น `%23` หาก PostgreSQL ใช้ Port `5433` ให้เปลี่ยน `5432` เป็น `5433`

หากยังไม่ใช้ Google Classroom ให้ตั้งค่า:

```env
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
```

## ติดตั้งครั้งแรก

เปิด PowerShell ในโฟลเดอร์ SecureExam แล้วรัน:

```powershell
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

## เปิดและปิดระบบ

- เปิดระบบ: ดับเบิลคลิก `Start-SecureExam.bat`
- เข้าใช้งาน: http://localhost:5173
- หยุดระบบ: ดับเบิลคลิก `Stop-SecureExam.bat`

เข้าสู่ระบบด้วยอีเมลและรหัสผ่านที่กำหนดใน `BOOTSTRAP_ADMIN_EMAIL` และ `BOOTSTRAP_ADMIN_PASSWORD`

อย่าปิดหน้าต่าง `SecureExam-Dev` ระหว่างใช้งาน เพราะเป็นหน้าต่าง Server

## แก้ปัญหาเบื้องต้น

- Port 4000 หรือ 5173 ถูกใช้: ปิดโปรแกรมที่ใช้พอร์ต หรือดับเบิลคลิก `Stop-SecureExam.bat`
- เชื่อมฐานข้อมูลไม่ได้: ตรวจ `DATABASE_URL`, Password และ Port PostgreSQL
- เปิดหน้าเว็บไม่ได้: ตรวจว่าหน้าต่าง `SecureExam-Dev` ยังเปิดอยู่
