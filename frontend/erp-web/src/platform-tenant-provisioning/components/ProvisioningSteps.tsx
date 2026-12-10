import { Check } from "lucide-react";
import type { ProvisioningStatus } from "../types";

const steps = ["Firma tanımı", "Veritabanı hazırlığı", "Kullanıma açılış"] as const;

export default function ProvisioningSteps({ job }: { job: ProvisioningStatus | null }) {
  const currentStep = job?.status === "Completed" ? 2 : job ? 1 : 0;

  return (
    <ol className="platform-provisioning-overview" aria-label="Firma hazırlama adımları">
      {steps.map((step, index) => (
        <li
          key={step}
          className={index === currentStep ? "is-current" : index < currentStep ? "is-complete" : undefined}
          aria-current={index === currentStep ? "step" : undefined}
        >
          <span className="platform-provisioning-step-marker" aria-hidden="true">
            {index < currentStep ? <Check size={18} /> : index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}
