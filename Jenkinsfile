// Declarative Jenkins pipeline for jenkins-cicd-pipeline.
//
// Flow: Checkout -> Install -> Test -> Build Docker Image -> Smoke Test
//       -> Push to registry (optional, parameterised) -> Deploy (placeholder)
//
// Honest status: this Jenkinsfile is written and reviewed as code, but it has
// NOT been run on a live Jenkins controller as part of building this project.
// Push and Deploy are guarded by build parameters (both default to false) so
// a plain build never needs registry credentials and never deploys anything.
//
// Agent requirements: Node.js >= 20, npm, Docker CLI + daemon access, curl.

pipeline {
    agent any

    options {
        timeout(time: 30, unit: 'MINUTES')
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        booleanParam(
            name: 'PUSH_IMAGE',
            defaultValue: false,
            description: 'Push the built image to REGISTRY. Requires a Jenkins username/password credential with ID "docker-registry-credentials". Leave off for a CI-only build.'
        )
        string(
            name: 'REGISTRY',
            defaultValue: '',
            description: 'Registry/namespace to push to, e.g. docker.io/<your-username> or <account>.dkr.ecr.<region>.amazonaws.com. Only used when PUSH_IMAGE is true.'
        )
        booleanParam(
            name: 'DEPLOY',
            defaultValue: false,
            description: 'Run the Deploy stage. Currently a documented placeholder that only echoes what a real deploy would do.'
        )
    }

    environment {
        IMAGE_NAME = 'jenkins-cicd-pipeline'
        // Unique, traceable tag per build; "latest" is also tagged locally.
        IMAGE_TAG = "${env.BUILD_NUMBER}"
        APP_PORT = '3000'
        NODE_ENV = 'test'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Install') {
            steps {
                sh 'node --version && npm --version'
                // Zero runtime dependencies today; `npm ci` still validates
                // package.json / package-lock.json are in sync.
                sh 'npm ci'
            }
        }

        stage('Test') {
            steps {
                // Node's built-in test runner can emit JUnit XML, which the
                // junit step in `post` publishes in the Jenkins UI.
                sh '''
                    mkdir -p test-results
                    node --test \
                      --test-reporter=spec --test-reporter-destination=stdout \
                      --test-reporter=junit --test-reporter-destination=test-results/junit.xml
                '''
            }
        }

        stage('Build Docker Image') {
            steps {
                sh "docker build -t ${env.IMAGE_NAME}:${env.IMAGE_TAG} -t ${env.IMAGE_NAME}:latest ."
                sh "docker image inspect ${env.IMAGE_NAME}:${env.IMAGE_TAG} --format 'Built {{.Id}}'"
            }
        }

        stage('Smoke Test') {
            steps {
                script {
                    def container = "ci-smoke-${env.BUILD_NUMBER}"
                    try {
                        // -P publishes the exposed port to a random host port,
                        // so parallel jobs / leftover containers cannot clash.
                        sh "docker run -d --name ${container} -P ${env.IMAGE_NAME}:${env.IMAGE_TAG}"
                        def hostPort = sh(
                            script: "docker port ${container} ${env.APP_PORT}/tcp | head -n 1 | sed 's/.*://'",
                            returnStdout: true
                        ).trim()
                        echo "Smoke testing http://127.0.0.1:${hostPort}/health"
                        // Retry for up to ~30s while the container starts.
                        sh """
                            for i in \$(seq 1 15); do
                              if curl -fsS "http://127.0.0.1:${hostPort}/health"; then
                                echo
                                echo 'Smoke test passed.'
                                exit 0
                              fi
                              echo "Not ready yet (attempt \$i), waiting 2s..."
                              sleep 2
                            done
                            echo 'Smoke test failed: /health never returned success.'
                            docker logs ${container} || true
                            exit 1
                        """
                    } finally {
                        sh "docker rm -f ${container} || true"
                    }
                }
            }
        }

        stage('Push to Registry') {
            when {
                expression { return params.PUSH_IMAGE }
            }
            environment {
                // docker login expects just the registry host, i.e. the part
                // of REGISTRY before the first '/'. For Docker Hub use
                // docker.io as REGISTRY's host part as documented in README.
                REGISTRY_HOST = "${params.REGISTRY ? params.REGISTRY.tokenize('/')[0] : ''}"
            }
            steps {
                script {
                    if (!params.REGISTRY?.trim()) {
                        error 'PUSH_IMAGE is true but REGISTRY is empty. Set REGISTRY, e.g. docker.io/<your-username>.'
                    }
                    def remoteImage = "${params.REGISTRY.trim()}/${env.IMAGE_NAME}"
                    // Credentials come from the Jenkins credential store via a
                    // binding — never hardcode secrets in this file. Create a
                    // "Username with password" credential with this exact ID
                    // (see README: Credentials setup).
                    withCredentials([usernamePassword(
                        credentialsId: 'docker-registry-credentials',
                        usernameVariable: 'REGISTRY_USER',
                        passwordVariable: 'REGISTRY_PASS'
                    )]) {
                        sh 'echo "$REGISTRY_PASS" | docker login "$REGISTRY_HOST" -u "$REGISTRY_USER" --password-stdin'
                        sh "docker tag ${env.IMAGE_NAME}:${env.IMAGE_TAG} ${remoteImage}:${env.IMAGE_TAG}"
                        sh "docker tag ${env.IMAGE_NAME}:${env.IMAGE_TAG} ${remoteImage}:latest"
                        sh "docker push ${remoteImage}:${env.IMAGE_TAG}"
                        sh "docker push ${remoteImage}:latest"
                        sh 'docker logout "$REGISTRY_HOST" || true'
                    }
                }
            }
        }

        stage('Deploy') {
            when {
                expression { return params.DEPLOY }
            }
            steps {
                // Placeholder by design — this project is not deployed.
                // A real deploy step would, for example, SSH to an EC2 host
                // and run `docker compose pull && docker compose up -d`, or
                // update an ECS service / Kubernetes deployment to the new
                // image tag, then re-check /health. Wire that up only once a
                // target environment and its credentials actually exist.
                echo "DEPLOY=true, but deploy is a documented placeholder: no target environment is configured, so nothing was deployed."
                echo "Image that would be deployed: ${params.REGISTRY ? params.REGISTRY + '/' : ''}${env.IMAGE_NAME}:${env.IMAGE_TAG}"
            }
        }
    }

    post {
        always {
            // Publish test results even when a later stage fails.
            junit allowEmptyResults: true, testResults: 'test-results/junit.xml'
            archiveArtifacts allowEmptyArchive: true, artifacts: 'test-results/**', fingerprint: true
            cleanWs()
        }
        success {
            echo "Pipeline succeeded: ${env.IMAGE_NAME}:${env.IMAGE_TAG} built and smoke-tested." +
                 (params.PUSH_IMAGE ? ' Image pushed to the registry.' : ' Push skipped (PUSH_IMAGE=false).')
        }
        failure {
            echo 'Pipeline failed. Check the stage logs above; test results (if any) are published on the build page.'
        }
    }
}
