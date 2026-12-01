import type { DoctorNoteComponent } from './doctor-note.component';

declare module './doctor-note.component' {
  interface DoctorNoteComponent {
    abdmHiTypes: string[];
  }
}

export {};
