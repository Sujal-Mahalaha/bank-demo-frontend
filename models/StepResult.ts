import { initDB, createModel } from 'lyzr-architect';

let _model: any = null;

export default async function getStepResultModel() {
  if (!_model) {
    await initDB();
    _model = createModel('StepResult', {
      session_id: { type: String, required: true },
      step_number: { type: Number, required: true },
      step_name: { type: String, required: true },
      uploaded_file_name: { type: String },
      extracted_data: { type: Object, default: {} },
      moj_verdict: { type: String },
    });
  }
  return _model;
}
