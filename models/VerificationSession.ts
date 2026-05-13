import { initDB, createModel } from 'lyzr-architect';

let _model: any = null;

export default async function getVerificationSessionModel() {
  if (!_model) {
    await initDB();
    _model = createModel('VerificationSession', {
      candidate_name: { type: String, required: true },
      status: { type: String, default: 'in_progress' },
      steps_completed: { type: Number, default: 0 },
      step_results: { type: Object, default: {} },
    });
  }
  return _model;
}
