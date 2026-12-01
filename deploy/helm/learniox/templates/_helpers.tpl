{{/*
Expand the name of the chart.
*/}}
{{- define "learniox.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "learniox.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "learniox.labels" -}}
helm.sh/chart: {{ include "learniox.name" . }}-{{ .Chart.Version | replace "+" "_" }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: learniox
{{- end }}

{{/*
Resolve the Secret name (pre-created external secret or chart-managed secret).
*/}}
{{- define "learniox.secretName" -}}
{{- if .Values.secrets.create -}}
{{ include "learniox.fullname" . }}-secrets
{{- else -}}
{{ .Values.secrets.existingSecret | default (printf "%s-secrets" (include "learniox.fullname" .)) }}
{{- end -}}
{{- end }}
