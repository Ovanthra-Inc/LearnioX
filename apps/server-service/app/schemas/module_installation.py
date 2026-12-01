from pydantic import BaseModel, ConfigDict


class SetModuleEnabledRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool
