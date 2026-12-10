# Production & QC Inspection Flow

เอกสารสรุปขั้นตอนการทำงานระหว่างฝ่ายผลิต (PD) และแผนกตรวจสอบคุณภาพ (QC) แบ่งเป็น 2 กระบวนการหลัก ได้แก่ **Flow Set Up (B/F 1 lot)** และ **Flow Last Piece (1 lot)**

> **วิธีนำไปใช้ใน draw.io:** คัดลอกเฉพาะโค้ดด้านใน ` ```mermaid ... ``` ` แล้วไปที่เมนู `Arrange` > `Insert` > `Advanced` > `Mermaid...` จากนั้นวางโค้ดและกด `Insert`

---

## 1. Flow Set Up (B/F 1 lot)

```mermaid
flowchart TD
    S1["1. Production Start Set Up<br/>(Key: Part Name, Part No., Item No./Code, Process)"]
    S1_1["1.1 PD Setup & Adjust M/C<br/>(บันทึกเวลา)"]
    S2["2. PD Start Inspection Part<br/>(บันทึกเวลา Start - Stop)"]
    S3["3. PD Clear Part<br/>(บันทึกเวลา)"]
    S4["4. PD Send Part + WOS to QC<br/>(บันทึกเวลา)"]
    S5["5. QC Received Setup Part<br/>(บันทึกเวลา)"]
    S6["6. QC Start Check Setup Part<br/>(บันทึกเวลา)"]
    D1{"ผลการตรวจสอบ QC"}
    S7["7. QC Check OK<br/>(บันทึกเวลา Finish)"]
    S8(["8. Production Start Run"])

    S1 --> S1_1
    S1_1 --> S2
    S2 --> S3
    S3 --> S4
    S4 --> S5
    S5 --> S6
    S6 --> D1
    D1 -- "Reject (แก้ไข/ปรับจูน)" --> S1_1
    D1 -- "OK" --> S7
    S7 --> S8
```

---

## 2. Flow Last Piece (Last Piece 1 lot)

```mermaid
flowchart TD
    L1["1. Production Start Last Piece<br/>(Key Data)"]
    L2["2. PD เก็บงานตัวสุดท้ายที่ Run"]
    L3["3. PD Inspection Part<br/>(บันทึกเวลา Start Time)"]
    L4["4. PD Send Part + Tag to QC<br/>(บันทึกเวลา)"]
    L5["5. QC Received Last Piece<br/>(บันทึกเวลา)"]
    L6["6. QC Start Check Last Piece<br/>(บันทึกเวลา)"]
    D2{"ผลการตรวจสอบ QC"}
    L7["7. QC Check OK<br/>(บันทึกเวลา Finish)"]
    L8(["PD Start Setup Next Model"])
    L_REJ(["QC Hold & Recall Part"])

    L1 --> L2
    L2 --> L3
    L3 --> L4
    L4 --> L5
    L5 --> L6
    L6 --> D2
    D2 -- "OK" --> L7
    L7 --> L8
    D2 -- "Reject" --> L_REJ
```