/**
 * NiW School Manager PLUG — school workbook schema and template seeding.
 * Schema upgrades are additive; this code never deletes tabs, rows or columns.
 */
const NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_ = '1.8.0';
const NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_ = '1.6.0';
const NIW_SCHOOL_WORKBOOK_TABS_ = {
  "School_Profile": [
    "School_ID",
    "School_Code",
    "School_Name",
    "School_Category",
    "Ownership_Type",
    "Offers_Creche",
    "Offers_Nursery",
    "Offers_Kindergarten",
    "Offers_Primary",
    "Offers_JHS",
    "Region",
    "District",
    "Community",
    "Street_Address",
    "GhanaPostGPS",
    "GPS_Latitude",
    "GPS_Longitude",
    "School_Phone",
    "Alternate_Phone",
    "Official_Email",
    "Headteacher_Name",
    "Headteacher_Phone",
    "Crest_Drive_File_ID",
    "Crest_Updated_At",
    "Registration_Application_ID",
    "School_Status",
    "Created_At",
    "Updated_At",
    "Schema_Version",
    "School_Motto",
    "Headteacher_Position"
  ],
  "School_Settings": [
    "Setting_Key",
    "Setting_Value",
    "Value_Type",
    "Updated_At",
    "Updated_By"
  ],
  "Learners": [
    "Learner_ID",
    "School_ID",
    "Admission_Number",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Date_of_Birth",
    "Gender",
    "Admission_Date",
    "Current_Class_ID",
    "Learner_Status",
    "Created_At",
    "Updated_At",
    "Full_Name",
    "Nationality",
    "Residential_Address",
    "Previous_School"
  ],
  "Teachers": [
    "Teacher_ID",
    "School_ID",
    "Staff_Number",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Phone_Number",
    "Email_Address",
    "Date_Joined",
    "Teacher_Status",
    "Created_At",
    "Updated_At"
  ],
  "Staff": [
    "Staff_ID",
    "School_ID",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Full_Name",
    "Staff_Category",
    "Role",
    "Department",
    "Phone_Number",
    "Email_Address",
    "Residential_Address",
    "Highest_Qualification",
    "Professional_Qualification",
    "Specialisation",
    "Employment_Type",
    "Employment_Start_Date",
    "Employment_End_Date",
    "Staff_Status",
    "Teacher_ID",
    "Created_At",
    "Updated_At"
  ],
  "Staff_Status_History": [
    "Status_History_ID",
    "School_ID",
    "Staff_ID",
    "Previous_Status",
    "New_Status",
    "Effective_Date",
    "Reason",
    "Changed_By",
    "Created_At"
  ],
  "Class_Management_Assignments": [
    "Management_Assignment_ID",
    "School_ID",
    "Staff_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At",
    "Updated_At",
    "End_Reason",
    "Legacy_Assignment_ID",
    "Ended_By",
    "Ended_At",
    "Supersedes_Assignment_ID",
    "Superseded_By",
    "Scheduled_End_Date",
    "Suspension_Reason",
    "Suspended_By",
    "Suspended_At",
    "Resumed_By",
    "Resumed_At"
  ],
  "Staff_Teaching_Class_Selections": [
    "Selection_ID", "School_ID", "Staff_ID", "Class_ID", "Academic_Year_ID", "Term_ID",
    "Start_Date", "End_Date", "Selection_Status", "Selected_By", "Created_At", "Updated_At"
  ],
  "Learner_Class_History": [
    "History_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Class_ID",
    "Start_Date",
    "End_Date",
    "Status",
    "Change_Reason",
    "Changed_By",
    "Created_At"
  ],
  "Classes": [
    "Class_ID",
    "School_ID",
    "Class_Code",
    "Class_Name",
    "Education_Level",
    "Grade_Order",
    "Section",
    "Capacity",
    "Class_Status",
    "Created_At",
    "Updated_At"
  ],
  "Subjects": [
    "Subject_ID",
    "School_ID",
    "Subject_Code",
    "Subject_Name",
    "Education_Level",
    "Subject_Category",
    "Display_Order",
    "Subject_Status",
    "Created_At",
    "Updated_At",
    "Applicable_Education_Levels"
  ],
  "Class_Subjects": [
    "Class_Subject_ID",
    "School_ID",
    "Class_ID",
    "Subject_ID",
    "Academic_Year_ID",
    "Is_Compulsory",
    "Status",
    "Term_ID"
  ],
  "Teacher_Assignments": [
    "Assignment_ID",
    "School_ID",
    "Teacher_ID",
    "Class_ID",
    "Subject_ID",
    "Assignment_Type",
    "Academic_Year_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At",
    "Term_ID",
    "Shared_Group_ID",
    "End_Reason",
    "Ended_By",
    "Ended_At",
    "Scheduled_End_Date"
  ],
  "Teacher_Assignment_Drafts": [
    "Draft_ID",
    "School_ID",
    "Staff_ID",
    "Draft_Status",
    "Draft_Version",
    "Created_By",
    "Created_At",
    "Updated_By",
    "Updated_At",
    "Confirmed_By",
    "Confirmed_At",
    "Confirmed_Batch_ID",
    "Confirmed_Count"
  ],
  "Teacher_Assignment_Draft_Items": [
    "Draft_Item_ID",
    "School_ID",
    "Draft_ID",
    "Class_ID",
    "Subject_ID",
    "Assignment_Type",
    "Academic_Year_ID",
    "Term_ID",
    "Start_Date",
    "End_Date",
    "Shared_Group_ID",
    "Item_Status",
    "Created_By",
    "Created_At",
    "Updated_By",
    "Updated_At",
    "Replaced_By",
    "Replaced_At",
    "Confirmed_Assignment_ID"
  ],
  "Academic_Years": [
    "Academic_Year_ID",
    "School_ID",
    "Academic_Year_Name",
    "Start_Date",
    "End_Date",
    "Academic_Year_Status",
    "Is_Current",
    "Created_At",
    "Updated_At"
  ],
  "Academic_Terms": [
    "Term_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_Name",
    "Term_Order",
    "Start_Date",
    "End_Date",
    "Term_Status",
    "Is_Current",
    "Score_Entry_Status",
    "Created_At",
    "Updated_At"
  ],
  "School_Calendar": [
    "Calendar_Event_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Event_Title",
    "Event_Type",
    "Start_Date",
    "End_Date",
    "Applies_To",
    "Description",
    "Event_Status",
    "Created_By",
    "Created_At"
  ],
  "Assessment_Schemes": [
    "Scheme_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Class_ID",
    "Subject_ID",
    "Scheme_Name",
    "Maximum_Total",
    "Calculation_Method",
    "Scheme_Status",
    "Created_At",
    "Updated_At"
  ],
  "Assessment_Components": [
    "Component_ID",
    "School_ID",
    "Scheme_ID",
    "Component_Name",
    "Component_Type",
    "Maximum_Mark",
    "Weight_Percentage",
    "Display_Order",
    "Is_Required",
    "Component_Status",
    "Created_At",
    "Updated_At"
  ],
  "Assessment_Entries": [
    "Entry_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Subject_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Component_ID",
    "Score",
    "Maximum_Mark",
    "Teacher_ID",
    "Entry_Date",
    "Last_Updated",
    "Entry_Status",
    "Entry_Revision",
    "Supersedes_Entry_ID",
    "Approved_By",
    "Approved_At"
  ],
  "Grading_Scales": [
    "Grade_Scale_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Class_ID",
    "Subject_ID",
    "Minimum_Score",
    "Maximum_Score",
    "Grade",
    "Remark",
    "Scale_Status"
  ],
  "Report_Settings": [
    "Report_Setting_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Setting_Key",
    "Setting_Value",
    "Updated_By",
    "Updated_At"
  ],
  "Report_Publications": [
    "Publication_ID",
    "Batch_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Class_ID",
    "Learner_ID",
    "Report_Version",
    "Drive_File_ID",
    "Batch_Drive_File_ID",
    "Snapshot_Reference",
    "Fee_Balance_At_Publication_Pesewas",
    "Fee_Balance_Type",
    "Number_Attended",
    "Total_School_Attendance_Days",
    "Absent_Days",
    "Excused_Days",
    "Unrecorded_Attendance_Days",
    "Attendance_Percentage",
    "Published_At",
    "Published_By",
    "Publication_Status",
    "Supersedes_Publication_ID"
  ],
  "Attendance_Settings": [
    "Attendance_Setting_ID",
    "School_ID",
    "Attendance_Mode",
    "Default_Session",
    "Allow_Late_Status",
    "Allow_Excused_Status",
    "Attendance_Threshold",
    
    "Updated_At",
    "Updated_By"
  ],
  "School_Attendance_Days": [
    "School_Attendance_Day_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Attendance_Scope_Type",
    "Scope_ID",
    "Day_Status",
    "Is_Countable_Day",
    "Scheduled_Session_Count",
    "Day_Notes",
    "Declared_By",
    "Declared_At",
    "Updated_By",
    "Updated_At",
    "Entry_Revision"
  ],
  "Attendance_Records": [
    "Attendance_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Session",
    "Attendance_Status",
    "Reason",
    "Recorded_By",
    "Recorded_At",
    "Updated_At",
    "Entry_Revision",
    "Supersedes_Attendance_ID"
  ],
  "Attendance_Submissions": [
    "Submission_ID",
    "School_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Session",
    "Submission_Status",
    "Submitted_By",
    "Submitted_At",
    "Reviewed_By",
    "Reviewed_At",
    "Review_Notes",
    "Learner_Count",
    "Recorded_Count",
    "Unrecorded_Count",
    "Created_At",
    "Updated_At",
    "Parent_Submission_ID",
    "Revision_Number"
  ],
  "Attendance_Submission_Items": [
    "Submission_Item_ID",
    "School_ID",
    "Submission_ID",
    "Learner_ID",
    "Attendance_Status",
    "Reason",
    "Created_At",
    "Correction_Flag",
    "Correction_Reason"
  ],
  "Fee_Categories": [
    "Fee_Category_ID",
    "School_ID",
    "Category_Name",
    "Description",
    "Category_Status"
  ],
  "Fee_Schedules": [
    "Fee_Schedule_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Class_ID",
    "Fee_Category_ID",
    "Amount_Pesewas",
    "Effective_Date",
    "Schedule_Status",
    "Created_By",
    "Created_At"
  ],
  "Learner_Fee_Charges": [
    "Charge_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Fee_Category_ID",
    "Fee_Schedule_ID",
    "Amount_Charged_Pesewas",
    "Due_Date",
    "Charge_Status",
    "Created_By",
    "Created_At"
  ],
  "Fee_Payments": [
    "Payment_ID",
    "School_ID",
    "Learner_ID",
    "Payment_Date",
    "Amount_Received_Pesewas",
    "Payment_Method",
    "Transaction_Reference",
    "Receipt_Number",
    "Received_By",
    "Payment_Status",
    "Confirmed_At",
    "Reversed_At",
    "Reversal_Reason",
    "Created_At"
  ],
  "Fee_Payment_Allocations": [
    "Allocation_ID",
    "School_ID",
    "Payment_ID",
    "Charge_ID",
    "Amount_Allocated_Pesewas",
    "Allocation_Status",
    "Allocated_At",
    "Created_By"
  ],
  "Fee_Adjustments": [
    "Adjustment_ID",
    "School_ID",
    "Charge_ID",
    "Adjustment_Type",
    "Amount_Pesewas",
    "Reason",
    "Requested_By",
    "Approved_By",
    "Adjustment_Date",
    "Adjustment_Status",
    "Approved_At",
    "Created_At"
  ],
  "Learner_Fee_Ledger": [
    "Ledger_Entry_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Transaction_Date",
    "Transaction_Type",
    "Debit_Amount_Pesewas",
    "Credit_Amount_Pesewas",
    "Source_Type",
    "Source_ID",
    "Reversal_Of_Entry_ID",
    "Carry_Forward_Of_Entry_ID",
    "Posting_Status",
    "Posted_By",
    "Posted_At",
    "Idempotency_Key"
  ],
  "School_Users": [
    "User_ID",
    "School_ID",
    "Firebase_UID",
    "First_Name",
    "Last_Name",
    "Email_Address",
    "Phone_Number",
    "Linked_Person_Type",
    "Linked_Person_ID",
    "Account_Status",
    "Invitation_Status",
    "Created_At",
    "Updated_At"
  ],
  "Roles": [
    "Role_ID",
    "School_ID",
    "Role_Name",
    "Role_Description",
    "Role_Type",
    "Role_Status",
    "Created_At"
  ],
  "Permissions": [
    "Permission_ID",
    "Module",
    "Action",
    "Description",
    "Risk_Level",
    "Is_Assignable_To_Schools"
  ],
  "Role_Permissions": [
    "Role_Permission_ID",
    "School_ID",
    "Role_ID",
    "Permission_ID",
    "Grant_Status",
    "Updated_By",
    "Updated_At"
  ],
  "User_Role_Assignments": [
    "Assignment_ID",
    "School_ID",
    "User_ID",
    "Role_ID",
    "Scope_Type",
    "Scope_ID",
    "Academic_Year_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At"
  ],
  "School_Audit_Logs": [
    "Log_ID",
    "School_ID",
    "User_ID",
    "Action",
    "Module",
    "Entity_Type",
    "Entity_ID",
    "Timestamp",
    "Change_Summary",
    "Outcome",
    "Request_ID"
  ],
  "Admission_Applications": [
    "Application_ID",
    "School_ID",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Date_of_Birth",
    "Gender",
    "Requested_Class_ID",
    "Application_Date",
    "Application_Status",
    "Reviewed_By",
    "Review_Date",
    "Decision_Notes",
    "Created_Learner_ID"
  ],
  "Guardian_Contacts": [
    "Guardian_ID",
    "School_ID",
    "First_Name",
    "Last_Name",
    "Phone_Number",
    "Alternate_Phone",
    "Email_Address",
    "Residential_Address",
    "Created_At",
    "Updated_At"
  ],
  "Learner_Guardians": [
    "Learner_Guardian_ID",
    "School_ID",
    "Learner_ID",
    "Guardian_ID",
    "Relationship",
    "Is_Primary_Contact",
    "Is_Emergency_Contact",
    "Can_Collect_Learner",
    "Relationship_Status",
    "Approved_By",
    "Created_At"
  ],
  "Data_Import_Batches": [
    "Import_Batch_ID",
    "School_ID",
    "Import_Type",
    "Source_File_Name",
    "Source_Drive_File_ID",
    "Uploaded_By",
    "Upload_Date",
    "Records_Received",
    "Records_Validated",
    "Records_Rejected",
    "Import_Status",
    "Approved_By",
    "Completed_At",
    "Import_Key",
    "Academic_Year_ID",
    "Created_At",
    "Records_Succeeded",
    "Records_Pending"
  ],
  "Data_Import_Rows": [
    "Import_Row_ID",
    "School_ID",
    "Import_Batch_ID",
    "Import_Key",
    "Source_Row_Number",
    "Row_Fingerprint",
    "Learner_ID",
    "Submitted_Name",
    "Class_ID",
    "Row_Status",
    "Error_Details",
    "Created_At",
    "Updated_At"
  ],
  "Data_Import_Errors": [
    "Error_ID",
    "Import_Batch_ID",
    "School_ID",
    "Row_Number",
    "Field_Name",
    "Submitted_Value",
    "Error_Type",
    "Error_Description",
    "Resolution_Status",
    "Resolved_By",
    "Resolved_At"
  ],
  "Guardian_Accounts": [
    "Guardian_Account_ID",
    "School_ID",
    "Guardian_ID",
    "Firebase_UID",
    "Email_Address",
    "Phone_Number",
    "Account_Status",
    "Last_Login",
    "Created_At"
  ],
  "Guardian_Portal_Permissions": [
    "Access_ID",
    "School_ID",
    "Guardian_ID",
    "Learner_ID",
    "Can_View_Reports",
    "Can_View_Attendance",
    "Can_View_Fees",
    "Can_Receive_Announcements",
    "Access_Status",
    "Approved_By",
    "Approved_At"
  ],
  "School_Announcements": [
    "Announcement_ID",
    "School_ID",
    "Title",
    "Message",
    "Announcement_Type",
    "Target_Type",
    "Published_By",
    "Publish_Date",
    "Expiry_Date",
    "Announcement_Status"
  ],
  "Announcement_Targets": [
    "Target_ID",
    "School_ID",
    "Announcement_ID",
    "Target_Type",
    "Target_Reference_ID",
    "Created_At"
  ],
  "Notification_Queue": [
    "Notification_ID",
    "School_ID",
    "Recipient_ID",
    "Related_Record_ID",
    "Notification_Type",
    "Channel",
    "Message_Content",
    "Scheduled_At",
    "Notification_Status",
    "Attempt_Count",
    "Created_At"
  ],
  "Notification_Delivery_Logs": [
    "Delivery_Log_ID",
    "Notification_ID",
    "School_ID",
    "Delivery_Channel",
    "Provider_Reference",
    "Attempt_Date",
    "Delivery_Status",
    "Failure_Reason"
  ],
  "Learner_Term_Comments": [
    "Comment_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Comment_Type",
    "Comment_Text",
    "Entered_By",
    "Approval_Status",
    "Approved_By",
    "Created_At",
    "Updated_At"
  ],
  "Academic_Year_Rollover_Log": [
    "Rollover_ID",
    "School_ID",
    "Previous_Academic_Year_ID",
    "New_Academic_Year_ID",
    "Rollover_Status",
    "Validation_Summary",
    "Learner_Progression_Summary",
    "Configuration_Copy_Summary",
    "Requested_By",
    "Approved_By",
    "Started_At",
    "Completed_At",
    "Idempotency_Key",
    "Failure_Details"
  ]
};

const NIW_DEFAULT_PERMISSION_ROWS_ = [
  [
    "DASHBOARD_VIEW",
    "DASHBOARD",
    "VIEW",
    "View authorised dashboard indicators",
    "LOW"
  ],
  [
    "LEARNERS_VIEW",
    "LEARNERS",
    "VIEW",
    "View learner records within assigned scope",
    "LOW"
  ],
  [
    "LEARNERS_CREATE",
    "LEARNERS",
    "CREATE",
    "Register learners",
    "MEDIUM"
  ],
  [
    "LEARNERS_UPDATE",
    "LEARNERS",
    "UPDATE",
    "Update learner records",
    "MEDIUM"
  ],
  [
    "TEACHERS_VIEW",
    "TEACHERS",
    "VIEW",
    "View teacher records",
    "LOW"
  ],
  [
    "TEACHERS_MANAGE",
    "TEACHERS",
    "MANAGE",
    "Manage teacher records",
    "HIGH"
  ],
  [
    "CLASSES_VIEW",
    "CLASSES",
    "VIEW",
    "View class records",
    "LOW"
  ],
  [
    "CLASSES_MANAGE",
    "CLASSES",
    "MANAGE",
    "Manage classes and sections",
    "HIGH"
  ],
  [
    "SUBJECTS_MANAGE",
    "SUBJECTS",
    "MANAGE",
    "Manage subject catalogue and class offerings",
    "HIGH"
  ],
  [
    "ASSIGNMENTS_MANAGE",
    "TEACHER_ASSIGNMENTS",
    "MANAGE",
    "Manage teacher assignments",
    "HIGH"
  ],
  [
    "ACADEMIC_CALENDAR_MANAGE",
    "ACADEMIC_CALENDAR",
    "MANAGE",
    "Manage academic years, terms and calendar",
    "HIGH"
  ],
  [
    "ASSESSMENTS_VIEW",
    "ASSESSMENTS",
    "VIEW",
    "View assessment records",
    "LOW"
  ],
  [
    "SCORES_ENTER",
    "ASSESSMENTS",
    "ENTER",
    "Enter assigned assessment scores",
    "MEDIUM"
  ],
  [
    "SCORES_CORRECT",
    "ASSESSMENTS",
    "CORRECT",
    "Request or apply authorised score corrections",
    "HIGH"
  ],
  [
    "SCORES_APPROVE",
    "ASSESSMENTS",
    "APPROVE",
    "Approve submitted assessment records",
    "HIGH"
  ],
  [
    "REPORTS_VIEW",
    "REPORTS",
    "VIEW",
    "View authorised academic reports",
    "LOW"
  ],
  [
    "REPORTS_PUBLISH",
    "REPORTS",
    "PUBLISH",
    "Publish official report snapshots",
    "HIGH"
  ],
  [
    "ATTENDANCE_VIEW",
    "ATTENDANCE",
    "VIEW",
    "View attendance records and summaries",
    "LOW"
  ],
  [
    "ATTENDANCE_RECORD",
    "ATTENDANCE",
    "RECORD",
    "Record learner attendance",
    "MEDIUM"
  ],
  [
    "ATTENDANCE_CORRECT",
    "ATTENDANCE",
    "CORRECT",
    "Correct attendance through revision records",
    "HIGH"
  ],
  [
    "ATTENDANCE_DAYS_MANAGE",
    "ATTENDANCE",
    "MANAGE_SCHOOL_DAYS",
    "Maintain the school instructional-day register",
    "HIGH"
  ],
  [
    "FEES_VIEW",
    "FEES",
    "VIEW",
    "View learner fee accounts and statements",
    "LOW"
  ],
  [
    "FEES_CHARGE",
    "FEES",
    "CHARGE",
    "Create learner fee charges",
    "MEDIUM"
  ],
  [
    "FEES_RECEIVE",
    "FEES",
    "RECEIVE",
    "Record and confirm fee receipts",
    "HIGH"
  ],
  [
    "FEES_ALLOCATE",
    "FEES",
    "ALLOCATE",
    "Allocate confirmed payments to charges",
    "MEDIUM"
  ],
  [
    "FEES_ADJUST_REQUEST",
    "FEES",
    "REQUEST_ADJUSTMENT",
    "Request a fee adjustment",
    "MEDIUM"
  ],
  [
    "FEES_ADJUST_APPROVE",
    "FEES",
    "APPROVE_ADJUSTMENT",
    "Approve a fee adjustment with separation of duties",
    "HIGH"
  ],
  [
    "FEES_REVERSE_PAYMENT",
    "FEES",
    "REVERSE_PAYMENT",
    "Reverse a confirmed payment through a compensating ledger entry",
    "CRITICAL"
  ],
  [
    "FEES_REPORTS",
    "FEES",
    "REPORT",
    "Generate school fee reports",
    "LOW"
  ],
  [
    "ADMISSIONS_VIEW",
    "ADMISSIONS",
    "VIEW",
    "View admission applications",
    "LOW"
  ],
  [
    "ADMISSIONS_REVIEW",
    "ADMISSIONS",
    "REVIEW",
    "Review and decide admission applications",
    "MEDIUM"
  ],
  [
    "IMPORTS_UPLOAD",
    "DATA_IMPORT",
    "UPLOAD",
    "Upload data for staging and validation",
    "MEDIUM"
  ],
  [
    "IMPORTS_APPROVE",
    "DATA_IMPORT",
    "APPROVE",
    "Approve staged data imports",
    "HIGH"
  ],
  [
    "USERS_MANAGE",
    "SCHOOL_USERS",
    "MANAGE",
    "Invite, suspend and manage school users",
    "CRITICAL"
  ],
  [
    "ROLES_MANAGE",
    "ACCESS_CONTROL",
    "MANAGE_ROLES",
    "Assign bounded school roles and scopes",
    "CRITICAL"
  ],
  [
    "SETTINGS_MANAGE",
    "SCHOOL_SETTINGS",
    "MANAGE",
    "Manage school settings",
    "HIGH"
  ],
  [
    "ANNOUNCEMENTS_MANAGE",
    "COMMUNICATIONS",
    "MANAGE",
    "Create and publish school announcements",
    "MEDIUM"
  ],
  [
    "AUDIT_VIEW",
    "AUDIT",
    "VIEW",
    "View authorised school audit records",
    "HIGH"
  ]
];

const NIW_DEFAULT_ROLES_ = [
  [
    "ROLE-SCHOOL-ADMIN",
    "School Administrator",
    "Full administration of this school workspace only."
  ],
  [
    "ROLE-HEADTEACHER",
    "Headteacher / Principal",
    "School leadership and oversight."
  ],
  [
    "ROLE-ACADEMIC-ADMIN",
    "Academic Administrator",
    "Academic configuration and reporting operations."
  ],
  [
    "ROLE-CLASS-TEACHER",
    "Class Teacher",
    "Assigned class operations."
  ],
  [
    "ROLE-SUBJECT-TEACHER",
    "Subject Teacher",
    "Assigned subject and class operations."
  ],
  [
    "ROLE-FEE-COLLECTOR",
    "Fee Collector / Bursar",
    "Fee collection and learner accounts."
  ],
  [
    "ROLE-ATTENDANCE-OFFICER",
    "Attendance Officer",
    "Attendance operations."
  ],
  [
    "ROLE-ADMISSIONS-REGISTRAR",
    "Admissions / Registrar",
    "Admissions and learner registration."
  ],
  [
    "ROLE-AUDITOR-READONLY",
    "Auditor / Read-only Officer",
    "Read-only authorised reports and audit information."
  ]
];

/**
 * Fast-path schema guard for authenticated workspace requests.
 * A current marker plus all expected tabs avoids repeating migration/seeding.
 * Missing/old markers or missing tabs trigger the additive migration once.
 */
function ensureSchoolWorkbookSchemaForRequest_(spreadsheet, expectedSchoolId) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED', 'A school workbook is required.');
  var profile = spreadsheet.getSheetByName('School_Profile');
  var currentVersion = false;
  if (profile && profile.getLastRow() >= 2 && profile.getLastColumn() > 0) {
    var headers = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    var schoolIndex = headers.indexOf('School_ID');
    var versionIndex = headers.indexOf('Schema_Version');
    if (schoolIndex >= 0 && versionIndex >= 0) {
      var values = profile.getRange(2, 1, 1, profile.getLastColumn()).getValues()[0];
      var profileSchoolId = String(values[schoolIndex] || '');
      if (profileSchoolId && profileSchoolId !== String(expectedSchoolId)) {
        throw apiError_('WORKBOOK_TENANT_MISMATCH', 'The school workbook profile does not match the trusted school account.');
      }
      currentVersion = profileSchoolId === String(expectedSchoolId) &&
        String(values[versionIndex] || '') === NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_;
    }
  }

  var names = Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  var missingTabs = names.filter(function (name) { return !spreadsheet.getSheetByName(name); });
  if (currentVersion && missingTabs.length === 0) {
    return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: false, missingTabs: [] };
  }

  // Only first access after a schema change (or a detected missing tab) pays
  // the migration cost. Recheck after locking in case another request migrated.
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    profile = spreadsheet.getSheetByName('School_Profile');
    currentVersion = false;
    if (profile && profile.getLastRow() >= 2 && profile.getLastColumn() > 0) {
      var lockedHeaders = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
        .map(function (value) { return String(value || '').trim(); });
      var lockedSchoolIndex = lockedHeaders.indexOf('School_ID');
      var lockedVersionIndex = lockedHeaders.indexOf('Schema_Version');
      if (lockedSchoolIndex >= 0 && lockedVersionIndex >= 0) {
        var lockedValues = profile.getRange(2, 1, 1, profile.getLastColumn()).getValues()[0];
        var lockedSchoolId = String(lockedValues[lockedSchoolIndex] || '');
        if (lockedSchoolId && lockedSchoolId !== String(expectedSchoolId)) {
          throw apiError_('WORKBOOK_TENANT_MISMATCH', 'The school workbook profile does not match the trusted school account.');
        }
        currentVersion = lockedSchoolId === String(expectedSchoolId) &&
          String(lockedValues[lockedVersionIndex] || '') === NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_;
      }
    }
    missingTabs = names.filter(function (name) { return !spreadsheet.getSheetByName(name); });
    if (!currentVersion || missingTabs.length) {
      var result = ensureSchoolWorkbookSchema_(spreadsheet, null);
      if (result.missingTabs.length) {
        throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'The school workbook could not be upgraded to the current schema.');
      }
      return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: true, missingTabs: [] };
    }
    return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: false, missingTabs: [] };
  } finally {
    lock.releaseLock();
  }
}

function ensureSchoolWorkbookSchema_(spreadsheet, schoolProfile) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED', 'A school workbook is required.');
  var names = Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  names.forEach(function (name,index) {
    var sheet = spreadsheet.getSheetByName(name);
    if (!sheet && index === 0) {
      var blank = spreadsheet.getSheets().find(function (candidate) {
        return candidate.getName() === 'Sheet1' && candidate.getLastRow() === 0 && candidate.getLastColumn() === 0;
      });
      if (blank) { blank.setName(name); sheet = blank; }
    }
    if (!sheet) sheet = spreadsheet.insertSheet(name);
    ensureWorkbookHeaderRow_(sheet,NIW_SCHOOL_WORKBOOK_TABS_[name]);
  });
  if (schoolProfile) writeInitialSchoolProfile_(spreadsheet,schoolProfile);
  seedSchoolDefaults_(spreadsheet);
  seedSchoolAccessDefaults_(spreadsheet);
  updateSchoolProfileSchemaVersion_(spreadsheet);
  return {
    schemaVersion:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
    templateVersion:NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
    requiredTabCount:names.length,
    requiredTabs:names,
    missingTabs:names.filter(function (name) { return !spreadsheet.getSheetByName(name); })
  };
}

/**
 * Initialise a bounded slice of the school workbook schema.
 * Chunk indexes are zero-based; seeding occurs only after the final slice.
 */
function ensureSchoolWorkbookSchemaChunk_(spreadsheet, schoolProfile, chunkIndex, chunkSize) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED','A school workbook is required.');
  var names=Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  var start=Number(chunkIndex)*Number(chunkSize);
  var end=Math.min(start+Number(chunkSize),names.length);
  if (!Number.isInteger(start) || start<0 || start>=names.length || end<=start) {
    throw apiError_('INVALID_SCHEMA_CHUNK','The workbook schema chunk is invalid.');
  }
  for (var index=start;index<end;index++) {
    var name=names[index], sheet=spreadsheet.getSheetByName(name);
    if (!sheet && index===0) {
      var blank=spreadsheet.getSheets().find(function(candidate) {
        return candidate.getName()==='Sheet1' && candidate.getLastRow()===0 && candidate.getLastColumn()===0;
      });
      if(blank){blank.setName(name);sheet=blank;}
    }
    if(!sheet)sheet=spreadsheet.insertSheet(name);
    ensureWorkbookHeaderRow_(sheet,NIW_SCHOOL_WORKBOOK_TABS_[name]);
  }
  if(end===names.length) {
    if(schoolProfile)writeInitialSchoolProfile_(spreadsheet,schoolProfile);
    seedSchoolDefaults_(spreadsheet);
    seedSchoolAccessDefaults_(spreadsheet);
  }
  return {start:start,end:end,total:names.length,complete:end===names.length,
    missingTabs:names.filter(function(name){return !spreadsheet.getSheetByName(name);})};
}

function ensureWorkbookHeaderRow_(sheet,expectedHeaders) {
  var lastColumn=sheet.getLastColumn();
  if (lastColumn===0) {
    sheet.getRange(1,1,1,expectedHeaders.length).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
    return;
  }
  var existing=sheet.getRange(1,1,1,lastColumn).getDisplayValues()[0]
    .map(function (value) { return String(value||'').trim(); });
  while (existing.length && existing[existing.length-1]==='') existing.pop();
  var compatible=existing.every(function (value,index) { return expectedHeaders[index]===value; });
  if (!compatible || existing.length>expectedHeaders.length) {
    throw apiError_('WORKBOOK_SCHEMA_MISMATCH','The school workbook has an incompatible header row in "'+sheet.getName()+'".');
  }
  if (existing.length<expectedHeaders.length) {
    sheet.getRange(1,existing.length+1,1,expectedHeaders.length-existing.length)
      .setValues([expectedHeaders.slice(existing.length)]);
  }
  sheet.setFrozenRows(1);
}

function writeInitialSchoolProfile_(spreadsheet,profile) {
  var sheet=spreadsheet.getSheetByName('School_Profile');
  var headers=NIW_SCHOOL_WORKBOOK_TABS_.School_Profile;
  var last=sheet.getLastRow();
  var rows=last>=2?sheet.getRange(2,1,last-1,headers.length).getValues():[];
  var idIndex=headers.indexOf('School_ID'), rowNumber=-1;
  rows.forEach(function (row,index) {
    var current=String(row[idIndex]||'');
    if (current===String(profile.School_ID)) rowNumber=index+2;
    else if (current) throw apiError_('WORKBOOK_TENANT_MISMATCH','The copied workbook already belongs to another school.');
  });
  if (rowNumber>0) return;
  if (last>=2 && rows.some(function (row) { return row.some(function (value) { return value!=='' && value!==null; }); })) {
    throw apiError_('WORKBOOK_PROFILE_NOT_EMPTY','The school profile contains unexpected data and requires review.');
  }
  var now=new Date().toISOString();
  var record=Object.assign({},profile,{
    Created_At:now,Updated_At:now,Schema_Version:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_
  });
  sheet.getRange(2,1,1,headers.length).setValues([headers.map(function (header) {
    return Object.prototype.hasOwnProperty.call(record,header)?record[header]:'';
  })]);
}

function seedSchoolDefaults_(spreadsheet) {
  seedDefaultSchoolSubjects_(spreadsheet);
  var sheet=spreadsheet.getSheetByName('School_Settings');
  var last=sheet.getLastRow();
  var existing=last>1?sheet.getRange(2,1,last-1,1).getDisplayValues().map(function (row) { return row[0]; }):[];
  var now=new Date().toISOString();
  [
    ['TIME_ZONE','Africa/Accra','TEXT'],
    ['DATE_FORMAT','DD/MM/YYYY','TEXT'],
    ['CURRENCY','GHS','TEXT'],
    ['CURRENCY_MINOR_UNIT','PESEWAS','TEXT'],
    ['REPORT_SHOW_CREST','TRUE','BOOLEAN'],
    ['REPORT_SHOW_ADDRESS','TRUE','BOOLEAN'],
    ['ATTENDANCE_DENOMINATOR_SOURCE','School_Attendance_Days','TEXT'],
    ['ATTENDANCE_MISSING_ENTRY_POLICY','UNRECORDED_NOT_ABSENT','TEXT']
  ].forEach(function (item) {
    if (existing.indexOf(item[0])===-1) sheet.appendRow([item[0],item[1],item[2],now,'NIW_SYSTEM']);
  });
}

/**
 * Seed the standard NiW Ghana basic-school subject catalogue once per school.
 * Existing school-managed catalogues are never overwritten or supplemented.
 * This is deliberately additive and idempotent for schema upgrades.
 */
function seedDefaultSchoolSubjects_(spreadsheet) {
  var sheet = spreadsheet.getSheetByName('Subjects');
  var profile = spreadsheet.getSheetByName('School_Profile');
  if (!sheet || !profile || profile.getLastRow() < 2) return;
  var profileHeaders = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  var schoolIdIndex = profileHeaders.indexOf('School_ID');
  if (schoolIdIndex < 0) return;
  var schoolId = String(profile.getRange(2, schoolIdIndex + 1).getValue() || '').trim();
  if (!schoolId) return;

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  var subjectSchoolIndex = headers.indexOf('School_ID');
  if (subjectSchoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The Subjects worksheet is missing its School_ID column.');
  if (sheet.getLastRow() > 1) {
    var existingRows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getDisplayValues();
    if (existingRows.some(function (row) { return String(row[subjectSchoolIndex] || '').trim() === schoolId; })) return;
  }

  var earlyYears = 'CRECHE,NURSERY,KINDERGARTEN';
  var sharedBasic = 'PRIMARY,JHS';
  var definitions = [
    ['PRESCHOOL-PENMANSHIP', 'Penmanship', earlyYears],
    ['PRESCHOOL-NUMERACY', 'Numeracy', earlyYears],
    ['PRESCHOOL-LANGUAGE-LITERACY', 'Language and Literacy', earlyYears],
    ['PRESCHOOL-OUR-WORLD-PEOPLE', 'Our World & Our People', earlyYears],
    ['PRESCHOOL-CREATIVE-ARTS', 'Creative Arts', earlyYears],
    ['BASIC-MATHEMATICS', 'Mathematics', sharedBasic],
    ['BASIC-ENGLISH-LANGUAGE', 'English Language', sharedBasic],
    ['BASIC-SCIENCE', 'Science', sharedBasic],
    ['BASIC-RELIGIOUS-MORAL-EDUCATION', 'Religious & Moral Education', sharedBasic],
    ['BASIC-COMPUTING', 'Computing', sharedBasic],
    ['BASIC-GHANAIAN-LANGUAGE', 'Ghanaian Language', sharedBasic],
    ['BASIC-FRENCH', 'French', sharedBasic],
    ['BASIC-PHYSICAL-EDUCATION', 'Physical Education', sharedBasic],
    ['PRIMARY-HISTORY', 'History', 'PRIMARY'],
    ['PRIMARY-OUR-WORLD-PEOPLE', 'Our World & Our People', 'PRIMARY'],
    ['PRIMARY-CREATIVE-ARTS', 'Creative Arts', 'PRIMARY'],
    ['JHS-SOCIAL-STUDIES', 'Social Studies', 'JHS'],
    ['JHS-CREATIVE-ARTS-DESIGN', 'Creative Arts & Design', 'JHS'],
    ['JHS-CAREER-TECHNOLOGY', 'Career Technology', 'JHS']
  ];
  var now = new Date().toISOString();
  definitions.forEach(function (item, index) {
    var levels = item[2].split(',');
    var record = {
      Subject_ID: 'SUB-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
      School_ID: schoolId,
      Subject_Code: item[0],
      Subject_Name: item[1],
      Education_Level: levels[0],
      Applicable_Education_Levels: item[2],
      Subject_Category: 'OTHER',
      Display_Order: index + 1,
      Subject_Status: 'ACTIVE',
      Created_At: now,
      Updated_At: now
    };
    sheet.appendRow(headers.map(function (header) {
      return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    }));
  });
}

function seedSchoolAccessDefaults_(spreadsheet) {
  var profileSheet = spreadsheet.getSheetByName('School_Profile');
  var schoolId = profileSheet && profileSheet.getLastRow() >= 2 ? String(profileSheet.getRange(2, 1).getValue() || '') : '';
  var permissionSheet=spreadsheet.getSheetByName('Permissions');
  var existingPermissionIds=readExistingFirstColumn_(permissionSheet);
  NIW_DEFAULT_PERMISSION_ROWS_.forEach(function (item) {
    var permissionId='PERM-'+item[0];
    if (existingPermissionIds.has(permissionId)) return;
    permissionSheet.appendRow([permissionId,item[1],item[2],item[3],item[4],true]);
  });

  // The template carries the global permission catalogue only. School-scoped
  // roles and role grants are seeded after a School_ID is written to the copy.
  if (!schoolId) return;

  var roleSheet=spreadsheet.getSheetByName('Roles');
  var existingRoles=readExistingFirstColumn_(roleSheet);
  NIW_DEFAULT_ROLES_.forEach(function (item) {
    if (existingRoles.has(item[0])) return;
    roleSheet.appendRow([item[0],schoolId,item[1],item[2],'BUILT_IN','ACTIVE',new Date().toISOString()]);
  });
  var rolePermissionSheet=spreadsheet.getSheetByName('Role_Permissions');
  var mapped=new Set();
  if (rolePermissionSheet.getLastRow()>1) {
    rolePermissionSheet.getRange(2,1,rolePermissionSheet.getLastRow()-1,4).getValues().forEach(function (row) {
      mapped.add(String(row[2])+'|'+String(row[3]));
    });
  }
  NIW_DEFAULT_PERMISSION_ROWS_.forEach(function (item) {
    var roleId='ROLE-SCHOOL-ADMIN', permissionId='PERM-'+item[0], key=roleId+'|'+permissionId;
    if (!mapped.has(key)) rolePermissionSheet.appendRow([
      'RP-'+Utilities.getUuid(),schoolId,roleId,permissionId,'GRANTED','NIW_SYSTEM',new Date().toISOString()
    ]);
  });
}

function readExistingFirstColumn_(sheet) {
  var set=new Set();
  if (sheet.getLastRow()>1) sheet.getRange(2,1,sheet.getLastRow()-1,1).getDisplayValues()
    .forEach(function (row) { if (row[0]) set.add(String(row[0])); });
  return set;
}

function nextWorkbookId_(sheet,prefix) {
  var max=0;
  if (sheet.getLastRow()>1) sheet.getRange(2,1,sheet.getLastRow()-1,1).getDisplayValues().forEach(function (row) {
    var match=String(row[0]||'').match(new RegExp('^'+prefix+'-(\\\\d+)$'));
    if (match) max=Math.max(max,Number(match[1]));
  });
  return prefix+'-'+String(max+1).padStart(6,'0');
}

function seedPrimarySchoolAdministrator_(spreadsheet,application,schoolId) {
  var applicant=application.applicant||{};
  var email=String(applicant.email||'').trim().toLowerCase();
  if (!email) throw apiError_('PRIMARY_ADMIN_EMAIL_MISSING','The approved application has no primary administrator email.');
  var userSheet=spreadsheet.getSheetByName('School_Users');
  var userHeaders=NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var last=userSheet.getLastRow(), userId='';
  if (last>1) userSheet.getRange(2,1,last-1,userHeaders.length).getValues().some(function (row) {
    if (String(row[userHeaders.indexOf('Email_Address')]||'').trim().toLowerCase()===email) {
      userId=String(row[userHeaders.indexOf('User_ID')]||'');
      return true;
    }
    return false;
  });
  if (!userId) {
    userId=nextWorkbookId_(userSheet,'USR');
    var parts=String(applicant.fullName||'').trim().replace(/\\\\s+/g,' ').split(' ');
    var record={
      User_ID:userId,School_ID:schoolId,Firebase_UID:'',First_Name:parts.shift()||'',
      Last_Name:parts.join(' '),Email_Address:email,Phone_Number:String(applicant.phone||''),
      Linked_Person_Type:'STAFF',Linked_Person_ID:'',Account_Status:'INVITED',
      Invitation_Status:'PREPARED',Created_At:new Date().toISOString(),Updated_At:new Date().toISOString()
    };
    userSheet.appendRow(userHeaders.map(function (header) { return record[header]||''; }));
  } else if (userSheet.getLastRow()>1) {
    var userRows=userSheet.getRange(2,1,userSheet.getLastRow()-1,userHeaders.length).getValues();
    for (var i=0;i<userRows.length;i++) {
      if (String(userRows[i][userHeaders.indexOf('User_ID')])===userId) {
        var rowNumber=i+2;
        if (String(userRows[i][userHeaders.indexOf('School_ID')])!==String(schoolId)) {
          throw apiError_('PRIMARY_ADMIN_TENANT_MISMATCH','The prepared primary administrator belongs to another school.');
        }
        if (String(userRows[i][userHeaders.indexOf('Account_Status')])!=='ACTIVE') {
          userSheet.getRange(rowNumber,userHeaders.indexOf('Invitation_Status')+1).setValue('PREPARED');
          userSheet.getRange(rowNumber,userHeaders.indexOf('Updated_At')+1).setValue(new Date().toISOString());
        }
        break;
      }
    }
  }

  var roleId='ROLE-SCHOOL-ADMIN';
  var assignments=spreadsheet.getSheetByName('User_Role_Assignments');
  var assignHeaders=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var assignmentExists=false;
  if (assignments.getLastRow()>1) {
    var existing=assignments.getRange(2,1,assignments.getLastRow()-1,assignHeaders.length).getValues();
    assignmentExists=existing.some(function (row) {
      return String(row[assignHeaders.indexOf('User_ID')])===userId &&
        String(row[assignHeaders.indexOf('Role_ID')])===roleId &&
        String(row[assignHeaders.indexOf('School_ID')])===String(schoolId);
    });
  }
  if (!assignmentExists) {
    var assignmentId=nextWorkbookId_(assignments,'URA');
    var assignment={
      Assignment_ID:assignmentId,School_ID:schoolId,User_ID:userId,Role_ID:roleId,
      Scope_Type:'SCHOOL',Scope_ID:'',Academic_Year_ID:'',Start_Date:'',
      End_Date:'',Assignment_Status:'PENDING_ACTIVATION',Assigned_By:'NIW_SYSTEM',
      Created_At:new Date().toISOString()
    };
    assignments.appendRow(assignHeaders.map(function (header) { return assignment[header]||''; }));
  }
  return {userId:userId,email:email,invitationStatus:'PREPARED'};
}

/** Keep the workbook profile's schema marker aligned after additive migrations. */
function updateSchoolProfileSchemaVersion_(spreadsheet) {
  var sheet=spreadsheet.getSheetByName('School_Profile');
  if(!sheet||sheet.getLastRow()<2)return;
  var headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
  var schoolIndex=headers.indexOf('School_ID'),versionIndex=headers.indexOf('Schema_Version'),updatedIndex=headers.indexOf('Updated_At');
  if(schoolIndex<0||versionIndex<0)return;
  var values=sheet.getRange(2,1,Math.max(1,sheet.getLastRow()-1),sheet.getLastColumn()).getValues();
  var schoolId=String(values[0][schoolIndex]||'');
  if(!schoolId)return;
  if(String(values[0][versionIndex]||'')!==NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_){
    sheet.getRange(2,versionIndex+1).setValue(NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_);
    if(updatedIndex>=0)sheet.getRange(2,updatedIndex+1).setValue(new Date().toISOString());
  }
}
