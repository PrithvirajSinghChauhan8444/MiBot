package classroom

import (
	"assistant/src/connectors/google_connector"
	"context"
	"fmt"
	"net/url"
	"sync"
)

const classroomSubmissionWorkers = 6

// fetchSubmissionStates reads the current user's submission state for each coursework item.
// Failed lookups yield an empty state rather than failing the whole listing.
func fetchSubmissionStates(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID string,
	courseworkIDs []string,
) []string {
	states := make([]string, len(courseworkIDs))
	if len(courseworkIDs) == 0 {
		return states
	}
	workerCount := min(classroomSubmissionWorkers, len(courseworkIDs))
	var wg sync.WaitGroup
	wg.Add(workerCount)
	for worker := 0; worker < workerCount; worker++ {
		go func(start int) {
			defer wg.Done()
			for idx := start; idx < len(courseworkIDs); idx += workerCount {
				states[idx] = fetchUserSubmissionState(ctx, client, account, courseID, courseworkIDs[idx])
			}
		}(worker)
	}
	wg.Wait()
	return states
}

func fetchUserSubmissionState(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, courseID, courseworkID string,
) string {
	endpoint := fmt.Sprintf(
		"%s/courses/%s/courseWork/%s/studentSubmissions?userId=me",
		client.ClassroomBaseURL(),
		url.PathEscape(courseID),
		url.PathEscape(courseworkID),
	)
	var data struct {
		StudentSubmissions []struct {
			State string `json:"state"`
		} `json:"studentSubmissions"`
	}
	if err := fetchClassroomJSON(ctx, client, account, endpoint, &data); err != nil {
		return ""
	}
	if len(data.StudentSubmissions) == 0 {
		return ""
	}
	return data.StudentSubmissions[0].State
}

func submissionIsTurnedIn(state string) bool {
	return state == "TURNED_IN" || state == "RETURNED"
}
