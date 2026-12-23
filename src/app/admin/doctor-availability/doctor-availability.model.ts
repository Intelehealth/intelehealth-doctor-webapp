/** Response of GET /turn-appointment/getDoctorAvailability (portal, Turn only). */

export interface DoctorTimeRange {
  startTime: string;     // e.g. "10:00 AM"
  endTime: string;       // e.g. "2:00 PM"
  startMinutes: number;  // minutes from midnight
  endMinutes: number;
}

export interface DoctorBookedAppointment {
  id: number;
  userUuid: string;
  drName: string;
  speciality: string;
  slotDate: string;      // DD/MM/YYYY
  slotTime: string;      // e.g. "12:45 PM"
  slotJsDate: string;
  slotDuration: number;
  slotDurationUnit: string;
  patientName: string;
  openMrsId: string;
  visitUuid: string;
}

export interface DoctorAvailability {
  userUuid: string;
  drName: string;
  speciality: string;
  ranges: DoctorTimeRange[];
  appointments: DoctorBookedAppointment[];
  totalSlots: number;
  bookedSlots: number;
  availableSlots: number;
}

export interface DoctorAvailabilitySummary {
  doctors: number;
  totalSlots: number;
  bookedSlots: number;
  availableSlots: number;
}

export interface DoctorAvailabilityResponse {
  date: string;          // DD/MM/YYYY
  slotDuration: number;
  slotDurationUnit: string;
  summary: DoctorAvailabilitySummary;
  doctors: DoctorAvailability[];
}
