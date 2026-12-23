import { AppConfigService } from 'src/app/services/app-config.service';
import { checkIsEnabled, VISIT_SECTIONS } from 'src/app/utils/visit-sections';
import { isFeaturePresent } from 'src/app/utils/utility-functions';

/**
 * Turn Server on (Admin Actions → Turn Server): Visit Summary v2 shows the same sections, order,
 * titles and options as the old Visit Summary does on that server. The old page takes these from
 * the published config (patient_visit_sections, patient_vitals_section, notes/attachment flags,
 * ai_llm_section) and FEATURES_LIST, so v2 reads the same values here.
 * With Turn off, every check returns the v2 default and nothing changes.
 */

/** v2 "Current visits" section key → old Visit Summary (patient_visit_sections) key. */
export const V2_TO_PVS_KEY: Record<string, string> = {
  consultation: VISIT_SECTIONS.consultation_details.key,
  checkup: VISIT_SECTIONS.check_up_reason.key,
  vitals: VISIT_SECTIONS.vitals.key,
  diagnostics: VISIT_SECTIONS.diagnostics.key,
  history: VISIT_SECTIONS.medical_history.key,
  physical: VISIT_SECTIONS.physical_examination.key,
  notes: VISIT_SECTIONS.additional_notes.key,
  documents: VISIT_SECTIONS.additional_documents.key,
  refer: VISIT_SECTIONS.refer_to_specialist.key,
};

/** Doctor's Note titles as the old Visit Summary shows them. */
export const TURN_NOTE_TITLES: Record<string, string> = {
  interaction: 'Call Details',
  referral: 'Referral',
};

export class TurnLayout {
  readonly enabled: boolean;

  constructor(private appConfig: AppConfigService) {
    this.enabled = !!appConfig?.isTurnServerEnabled;
  }

  private get pvs(): { key: string; name?: string; is_enabled: boolean; order?: number; sub_sections?: { name: string; is_enabled: boolean }[] }[] {
    return (this.appConfig?.patient_visit_sections || []) as any[];
  }

  private pvsSection(v2Key: string) {
    const key = V2_TO_PVS_KEY[v2Key];
    return key ? this.pvs.find(s => s.key === key) : undefined;
  }

  /** Current visits section shown? Same rules as the old page (checkIsEnabled). */
  showSection(v2Key: string): boolean {
    if (!this.enabled) { return true; }
    const section = this.pvsSection(v2Key);
    if (!section) { return false; }
    const summary = this.appConfig?.patient_visit_summary;
    return checkIsEnabled(section.key, section.is_enabled, {
      hasVitalsEnabled: this.appConfig?.patient_vitals_section,
      notes_section: summary?.notes_section,
      attachment_section: summary?.attachment_section,
    }).is_enabled;
  }

  /** Section title from the config, as the old page shows it. */
  sectionTitle(v2Key: string, fallback: string): string {
    if (!this.enabled) { return fallback; }
    return this.pvsSection(v2Key)?.name || fallback;
  }

  /** patient_interaction sub-section (HW / Patient) enabled — old "Call Details" rows. */
  interactionSub(name: 'HW' | 'Patient'): boolean {
    if (!this.enabled) { return true; }
    const section = this.pvs.find(s => s.key === 'patient_interaction');
    return !!section?.is_enabled && !!section.sub_sections?.find(sub => sub.name === name)?.is_enabled;
  }

  /** Old "Call Details" panel is shown when HW or Patient interaction is on. */
  get showInteraction(): boolean {
    return !this.enabled || this.interactionSub('HW') || this.interactionSub('Patient');
  }

  /** Old page hides the AI "Ayu suggested questions" — it has none. */
  get showAyuQuestions(): boolean {
    return !this.enabled;
  }

  /** Old page: Note shown only with "visitNotes" in FEATURES_LIST and AI off. */
  get showNote(): boolean {
    if (!this.enabled) { return true; }
    return isFeaturePresent('visitNotes') && !this.appConfig?.ai_llm_section;
  }

  /** Old page: Advice only with "advice" in FEATURES_LIST. */
  get showAdvice(): boolean {
    return !this.enabled || isFeaturePresent('advice');
  }

  /** Old page: Follow-up only with "visitFollowUp" in FEATURES_LIST. */
  get showFollowUp(): boolean {
    return !this.enabled || isFeaturePresent('visitFollowUp');
  }

  /** Old page: follow-up Time only with "followUpTime" in FEATURES_LIST (not required otherwise). */
  get showFollowUpTime(): boolean {
    return !this.enabled || isFeaturePresent('followUpTime');
  }

  /** Quick follow-up chips (3/7/10/30 days) are v2-only. */
  get showQuickFollowUp(): boolean {
    return !this.enabled;
  }

  noteTitle(key: string, fallback: string): string {
    return this.enabled ? (TURN_NOTE_TITLES[key] || fallback) : fallback;
  }

  /**
  * AP2.0 x IDA field sheet: Turn (AP2.0) keeps "AP2.0 Only" + "Common Fields" and hides "IDA Only".
  * True when an IDA-only field should be shown (i.e. Turn is off).
  */
  get showIdaOnly(): boolean {
    return !this.enabled;
  }
}
